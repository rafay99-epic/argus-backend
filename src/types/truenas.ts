/**
 * TrueNAS API response types.
 *
 * Note: These cover the fields we use in Argus, not the full TrueNAS API.
 * Full schema: https://api.truenas.com/
 */

/** JSON-RPC 2.0 envelope shapes. */
export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: number;
  method: string;
  params?: unknown[];
}

export interface JsonRpcSuccess<T> {
  jsonrpc: '2.0';
  id: number;
  result: T;
}

export interface JsonRpcError {
  jsonrpc: '2.0';
  id: number;
  error: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export type JsonRpcResponse<T = unknown> = JsonRpcSuccess<T> | JsonRpcError;

/** `system.info` */
export interface SystemInfo {
  version: string;
  hostname: string;
  physmem: number;
  model: string;
  cores: number;
  physical_cores: number;
  loadavg: [number, number, number];
  uptime: string;
  uptime_seconds: number;
  system_serial: string | null;
  system_product: string;
  system_manufacturer: string;
  boottime: string;
  datetime: string;
  birthday: string | null;
  timezone: string;
}

/** `pool.query` returns an array of these. */
export interface PoolInfo {
  id: number;
  name: string;
  guid: string;
  status: string;
  healthy: boolean;
  size: number | null;
  allocated: number | null;
  free: number | null;
  fragmentation: string | null;
  scan: {
    state: string;
    end_time: string | null;
    errors: number;
  } | null;
}

/** Known TrueNAS app states. The API may add new ones, hence the open string. */
export type AppState = 'RUNNING' | 'STOPPED' | 'DEPLOYING' | 'CRASHED';

/** `app.query` returns an array of these (TrueNAS Scale apps). */
export interface AppInfo {
  id: string;
  name: string;
  /** One of {@link AppState}, but the API can return other strings. */
  state: string;
  upgrade_available: boolean;
  human_version: string;
  version: string;
  metadata?: {
    title?: string;
    description?: string;
    icon?: string;
  };
  active_workloads?: {
    containers: number;
    used_ports?: unknown[];
  };
}

/** Reporting endpoints — TrueNAS uses Netdata under the hood. */
export interface ReportingDataPoint {
  start: number;
  end: number;
  data: number[][];
  legend: string[];
  aggregations?: {
    min: number[];
    max: number[];
    mean: number[];
  };
}
