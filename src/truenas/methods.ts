/**
 * Typed wrappers around the TrueNAS WebSocket client.
 * Adding methods here keeps route handlers simple and type-safe.
 */
import { truenas } from '@/truenas/client';
import type { AppInfo, PoolInfo, ReportingDataPoint, SystemInfo } from '@/types/truenas';

/** Basic system info (uptime, hostname, model, memory, CPU, etc.) */
export function getSystemInfo(): Promise<SystemInfo> {
  return truenas.call<SystemInfo>('system.info');
}

/** Cheap connectivity check. */
export function ping(): Promise<string> {
  return truenas.call<string>('core.ping');
}

/** All storage pools with health and capacity. */
export function getPools(): Promise<PoolInfo[]> {
  return truenas.call<PoolInfo[]>('pool.query');
}

/** All installed TrueNAS Scale apps with state. */
export function getApps(): Promise<AppInfo[]> {
  return truenas.call<AppInfo[]>('app.query');
}

/**
 * Reporting / metrics — TrueNAS uses Netdata internally.
 * `graph` is the metric category, e.g. 'cpu', 'memory', 'load', 'interface'.
 * Returns time-series data points the mobile app can chart.
 */
export function getReportingGraph(
  graph: 'cpu' | 'memory' | 'load' | 'interface',
  params: { start?: number; end?: number } = {},
): Promise<ReportingDataPoint[]> {
  const filter = [{ name: graph, identifier: graph === 'interface' ? 'eth0' : undefined }];
  return truenas.call<ReportingDataPoint[]>('reporting.netdata_get_data', [filter, params]);
}
