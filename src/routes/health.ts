import { Hono } from 'hono';
import { truenas } from '@/truenas/client';
import { ping } from '@/truenas/methods';
import { logger } from '@/utils/logger';
import { ARGUS_VERSION } from '@/version';

export const healthRoutes = new Hono();

/**
 * Liveness probe for Docker / orchestrator healthchecks.
 * Returns 200 if the backend process is up. Does NOT depend on
 * TrueNAS reachability.
 *
 * Also reports the build version so operators can confirm at a
 * glance which image is actually running after a deploy.
 *
 * Intentionally unauthenticated — public readiness signals are
 * the standard pattern for container orchestrators.
 */
healthRoutes.get('/health', (c) =>
  c.json({
    status: 'ok',
    service: 'argus-backend',
    version: ARGUS_VERSION,
    timestamp: new Date().toISOString(),
  }),
);

/**
 * Readiness probe: returns 200 only if the TrueNAS WebSocket is
 * connected and responsive. Use for "is the upstream OK?".
 *
 * Intentionally returns no error detail — full reason is logged
 * server-side. Clients only learn `ok` vs `unavailable` to avoid
 * leaking upstream internals to unauthenticated probes.
 */
healthRoutes.get('/ready', async (c) => {
  if (!truenas.isConnected()) {
    return c.json({ status: 'unavailable' }, 503);
  }
  try {
    await ping();
    return c.json({ status: 'ok' });
  } catch (err) {
    logger.warn('Readiness check failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return c.json({ status: 'unavailable' }, 503);
  }
});
