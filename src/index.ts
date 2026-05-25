/**
 * Argus backend entry point.
 *
 * - Connects to TrueNAS via WebSocket JSON-RPC at startup
 * - Exposes a typed REST API to the Argus mobile app
 * - Single long-lived WS connection, auto-reconnect on failure
 */
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { logger as honoLogger } from 'hono/logger';
import { requestId } from 'hono/request-id';
import { secureHeaders } from 'hono/secure-headers';
import { timeout } from 'hono/timeout';
import { HTTPException } from 'hono/http-exception';
import { rateLimiter } from 'hono-rate-limiter';
import { env, getCorsOrigins } from '@/config/env';
import { logger } from '@/utils/logger';
import { getClientIp } from '@/utils/client-ip';
import { truenas } from '@/truenas/client';
import { ARGUS_VERSION } from '@/version';
import { healthRoutes } from '@/routes/health';
import { systemRoutes } from '@/routes/system';
import { poolsRoutes } from '@/routes/pools';
import { appsRoutes } from '@/routes/apps';
import { metricsRoutes } from '@/routes/metrics';

const app = new Hono();

const corsOrigins = getCorsOrigins();

// Request ID — assigned per request, propagated to logs.
app.use('*', requestId());

// CORS — configurable via CORS_ORIGIN, defaults to "*".
app.use(
  '*',
  cors({
    origin: corsOrigins,
    allowMethods: ['GET', 'OPTIONS'],
    allowHeaders: ['Authorization', 'Content-Type'],
    maxAge: 600,
  }),
);

// Standard security response headers.
app.use('*', secureHeaders());

// All routes are GET-only, so any body is suspicious. Reject anything
// over 1 KB as defense in depth against accidental or hostile clients.
app.use(
  '*',
  bodyLimit({
    maxSize: 1024,
    onError: (c) => c.json({ error: 'Request body too large' }, 413),
  }),
);

// Per-request timeout — prevents a hung TrueNAS from tying up a
// connection forever. The route still runs, but the client gets a 504
// once the budget is exceeded.
app.use(
  '*',
  timeout(
    env.REQUEST_TIMEOUT_MS,
    () =>
      new HTTPException(504, {
        message: 'Upstream timeout',
      }),
  ),
);

// Rate limit by client IP. Public probes (/health, /ready) count
// against the same bucket so abuse of those is throttled too. Tighten
// or relax via RATE_LIMIT_MAX / RATE_LIMIT_WINDOW_MS.
app.use(
  '*',
  rateLimiter({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    limit: env.RATE_LIMIT_MAX,
    standardHeaders: 'draft-6',
    keyGenerator: (c) => getClientIp(c),
    handler: (c) =>
      c.json({ error: 'Too many requests' }, 429, {
        'Retry-After': String(Math.ceil(env.RATE_LIMIT_WINDOW_MS / 1000)),
      }),
  }),
);

// Access log — includes method, path, status, latency.
app.use('*', honoLogger());

// Routes
app.route('/', healthRoutes);
app.route('/', systemRoutes);
app.route('/', poolsRoutes);
app.route('/', appsRoutes);
app.route('/', metricsRoutes);

// 404
app.notFound((c) => c.json({ error: 'Not found' }, 404));

/**
 * Error handler.
 *
 * In production we return a generic message so we don't leak internal
 * details such as TrueNAS error text. In non-production we return the
 * real message to make debugging easier. The full error including the
 * stack is always logged with the request id for correlation.
 */
app.onError((err, c) => {
  // Hono's HTTPException carries the intended status and message;
  // pass it through to the client unchanged.
  if (err instanceof HTTPException) {
    logger.warn('HTTP exception', {
      requestId: c.get('requestId'),
      status: err.status,
      message: err.message,
      path: c.req.path,
    });
    return err.getResponse();
  }

  logger.error('Unhandled error', {
    requestId: c.get('requestId'),
    error: err.message,
    stack: err.stack,
    path: c.req.path,
  });
  if (env.NODE_ENV === 'production') {
    return c.json({ error: 'Internal server error' }, 500);
  }
  return c.json({ error: err.message }, 500);
});

// Boot
function start(): void {
  logger.info('Starting argus-backend', {
    version: ARGUS_VERSION,
    host: env.HOST,
    port: env.PORT,
    truenas: env.TRUENAS_HOST,
    cors: corsOrigins,
    nodeEnv: env.NODE_ENV,
    trustProxy: env.TRUST_PROXY,
    rateLimit: `${String(env.RATE_LIMIT_MAX)}/${String(env.RATE_LIMIT_WINDOW_MS)}ms`,
    requestTimeoutMs: env.REQUEST_TIMEOUT_MS,
  });

  if (!env.ARGUS_API_TOKEN) {
    logger.warn(
      'ARGUS_API_TOKEN is not set — all routes are open. ' +
        'Set this in production unless access is gated at the network layer.',
    );
  }

  // Connect to TrueNAS on startup. Don't block server start if it fails —
  // the client will keep retrying in the background.
  truenas.connect().catch((err: unknown) => {
    logger.error('Initial TrueNAS connection failed (will retry)', {
      error: err instanceof Error ? err.message : String(err),
    });
  });

  const server = Bun.serve({
    hostname: env.HOST,
    port: env.PORT,
    fetch: app.fetch,
  });

  logger.info('HTTP server listening', {
    url: `http://${server.hostname ?? env.HOST}:${String(server.port)}`,
  });
}

// Graceful shutdown
function shutdown(): void {
  logger.info('Shutting down');
  truenas.close();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

try {
  start();
} catch (err: unknown) {
  logger.error('Failed to start', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
}
