/**
 * TrueNAS WebSocket JSON-RPC 2.0 client.
 *
 * - Maintains a single long-lived WebSocket connection to TrueNAS.
 * - Authenticates with an API key after connecting.
 * - Tracks pending requests by id and resolves promises on response.
 * - Auto-reconnects with exponential backoff on disconnect.
 *
 * Reference: https://api.truenas.com/ (JSON-RPC over WebSocket)
 */
import { env } from '@/config/env';
import { logger } from '@/utils/logger';
import type { JsonRpcRequest, JsonRpcResponse } from '@/types/truenas';

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  method: string;
  timeoutHandle: ReturnType<typeof setTimeout>;
}

const REQUEST_TIMEOUT_MS = 15_000;
const INITIAL_RECONNECT_DELAY_MS = 1_000;
const MAX_RECONNECT_DELAY_MS = 30_000;
const HEARTBEAT_INTERVAL_MS = 30_000;

/**
 * Maximum size of a single incoming WebSocket frame we will parse,
 * in bytes (5 MB). Defense against a malformed or malicious upstream
 * sending an unbounded payload. TrueNAS responses are typically small;
 * legitimate responses approaching this size would already indicate
 * a misuse of the API.
 */
const MAX_MESSAGE_BYTES = 5 * 1024 * 1024;

/** Wrap around well before Number.MAX_SAFE_INTEGER. */
const MAX_REQUEST_ID = Number.MAX_SAFE_INTEGER - 1;

export class TrueNasClient {
  private ws: WebSocket | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, PendingRequest>();
  private reconnectDelay = INITIAL_RECONNECT_DELAY_MS;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private isAuthenticated = false;
  private connectPromise: Promise<void> | null = null;
  private isShuttingDown = false;

  constructor(
    private readonly host: string,
    private readonly apiKey: string,
    private readonly useSsl: boolean,
  ) {}

  /** Connect and authenticate. Resolves once auth is complete. */
  connect(): Promise<void> {
    if (this.connectPromise) {
      return this.connectPromise;
    }
    this.connectPromise = new Promise((resolve, reject) => {
      this.openSocket(resolve, reject);
    });
    return this.connectPromise;
  }

  private openSocket(onReady: () => void, onFail: (err: Error) => void): void {
    const url = `${this.useSsl ? 'wss' : 'ws'}://${this.host}/api/current`;
    logger.info('Connecting to TrueNAS', { url });

    const ws = new WebSocket(url);
    this.ws = ws;
    this.isAuthenticated = false;

    ws.addEventListener('open', () => {
      logger.info('WebSocket open, authenticating');
      this.authenticate()
        .then(() => {
          this.isAuthenticated = true;
          this.reconnectDelay = INITIAL_RECONNECT_DELAY_MS;
          this.startHeartbeat();
          logger.info('TrueNAS client ready');
          onReady();
        })
        .catch((err: unknown) => {
          const error = err instanceof Error ? err : new Error(String(err));
          logger.error('Authentication failed', { error: error.message });
          // Clear the cached promise so subsequent connect() calls start
          // a fresh socket instead of returning the rejected one. Also
          // close the underlying socket explicitly — otherwise it stays
          // open in a half-broken state until TrueNAS times us out.
          this.connectPromise = null;
          try {
            ws.close();
          } catch {
            // ignore close errors during cleanup
          }
          onFail(error);
          this.scheduleReconnect();
        });
    });

    ws.addEventListener('message', (event) => {
      this.handleMessage(event.data);
    });

    ws.addEventListener('close', (event) => {
      logger.warn('WebSocket closed', { code: event.code, reason: event.reason });
      this.cleanup();
      if (!this.isShuttingDown) {
        this.scheduleReconnect();
      }
    });

    ws.addEventListener('error', (event) => {
      const errMsg = event instanceof ErrorEvent ? event.message : 'WebSocket error';
      logger.error('WebSocket error', { error: errMsg });
    });
  }

  private async authenticate(): Promise<void> {
    // TrueNAS 25.04+ uses `auth.login_with_api_key` with the API key as the single param.
    const result = await this.callRaw<boolean>('auth.login_with_api_key', [this.apiKey]);
    if (!result) {
      throw new Error('API key rejected by TrueNAS');
    }
  }

  private handleMessage(data: unknown): void {
    if (typeof data !== 'string') {
      return;
    }
    if (data.length > MAX_MESSAGE_BYTES) {
      logger.warn('Dropped oversized WebSocket message', { bytes: data.length });
      return;
    }
    let parsed: JsonRpcResponse;
    try {
      parsed = JSON.parse(data) as JsonRpcResponse;
    } catch (err) {
      logger.warn('Failed to parse message', { error: String(err) });
      return;
    }

    const id = parsed.id;
    if (typeof id !== 'number') {
      // Server-initiated notification (collection events, etc.). Ignore for MVP.
      return;
    }

    const pending = this.pending.get(id);
    if (!pending) {
      logger.debug('Received response for unknown id', { id });
      return;
    }
    this.pending.delete(id);
    clearTimeout(pending.timeoutHandle);

    if ('error' in parsed) {
      pending.reject(new Error(`TrueNAS error (${pending.method}): ${parsed.error.message}`));
    } else {
      pending.resolve(parsed.result);
    }
  }

  /**
   * Send a JSON-RPC call, returning a promise that resolves with the result.
   * Caller is expected to know the response shape and cast accordingly.
   */
  async call<T>(method: string, params: unknown[] = []): Promise<T> {
    if (this.ws?.readyState !== WebSocket.OPEN || !this.isAuthenticated) {
      await this.connect();
    }
    return this.callRaw<T>(method, params);
  }

  /** Allocate the next JSON-RPC request id, wrapping safely. */
  private allocateId(): number {
    if (this.nextId >= MAX_REQUEST_ID) {
      this.nextId = 1;
    }
    return this.nextId++;
  }

  /** Internal: send a request without waiting for auth (used during auth itself). */
  private callRaw<T>(method: string, params: unknown[]): Promise<T> {
    const ws = this.ws;
    if (ws?.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('WebSocket not open'));
    }
    const id = this.allocateId();
    const req: JsonRpcRequest = { jsonrpc: '2.0', id, method, params };

    return new Promise<T>((resolve, reject) => {
      const timeoutHandle = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Request timeout: ${method}`));
      }, REQUEST_TIMEOUT_MS);

      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
        method,
        timeoutHandle,
      });

      ws.send(JSON.stringify(req));
    });
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      // `core.ping` is a cheap method that exists on TrueNAS for keepalive.
      this.call<string>('core.ping').catch((err: unknown) => {
        logger.warn('Heartbeat failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }, HEARTBEAT_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private cleanup(): void {
    this.stopHeartbeat();
    this.isAuthenticated = false;
    this.connectPromise = null;
    for (const [, pending] of this.pending) {
      clearTimeout(pending.timeoutHandle);
      pending.reject(new Error('Connection lost'));
    }
    this.pending.clear();
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.isShuttingDown) {
      return;
    }
    const delay = this.reconnectDelay;
    logger.info('Reconnecting in', { ms: delay });
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.reconnectDelay = Math.min(this.reconnectDelay * 2, MAX_RECONNECT_DELAY_MS);
      this.connect().catch((err: unknown) => {
        logger.error('Reconnect failed', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }, delay);
  }

  /** Whether the client is currently connected and authenticated. */
  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN && this.isAuthenticated;
  }

  /** Graceful shutdown — called on process exit. */
  close(): void {
    this.isShuttingDown = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.cleanup();
    this.ws?.close();
    this.ws = null;
  }
}

/** Singleton instance used across the app. */
export const truenas = new TrueNasClient(
  env.TRUENAS_HOST,
  env.TRUENAS_API_KEY,
  env.TRUENAS_USE_SSL,
);
