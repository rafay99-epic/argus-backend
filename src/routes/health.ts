import { Hono } from 'hono';
import { truenas } from '@/truenas/client';
import { ping } from '@/truenas/methods';

export const healthRoutes = new Hono();

/**
 * Liveness probe for Docker/healthchecks. Always returns 200 if the
 * backend process is up. Does NOT depend on TrueNAS reachability.
 */
healthRoutes.get('/health', (c) =>
  c.json({
    status: 'ok',
    service: 'argus-backend',
    timestamp: new Date().toISOString(),
  }),
);

/**
 * Readiness probe: returns 200 only if the TrueNAS WebSocket
 * is connected and responsive. Use this for "is the upstream OK?".
 */
healthRoutes.get('/ready', async (c) => {
  if (!truenas.isConnected()) {
    return c.json({ status: 'unavailable', reason: 'TrueNAS WebSocket not connected' }, 503);
  }
  try {
    await ping();
    return c.json({ status: 'ok' });
  } catch (err) {
    return c.json(
      {
        status: 'unavailable',
        reason: err instanceof Error ? err.message : 'unknown error',
      },
      503,
    );
  }
});
