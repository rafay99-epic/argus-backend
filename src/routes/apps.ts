import { Hono } from 'hono';
import { requireAuth } from '@/middleware/auth';
import { getApps } from '@/truenas/methods';
import { logger } from '@/utils/logger';

export const appsRoutes = new Hono();

appsRoutes.use('*', requireAuth);

/**
 * GET /apps
 * Returns all installed TrueNAS Scale apps and their current state.
 */
appsRoutes.get('/apps', async (c) => {
  try {
    const apps = await getApps();
    return c.json({
      apps: apps.map((a) => ({
        id: a.id,
        name: a.name,
        state: a.state,
        version: a.human_version,
        upgrade_available: a.upgrade_available,
        title: a.metadata?.title ?? a.name,
        description: a.metadata?.description ?? null,
        icon: a.metadata?.icon ?? null,
        containers: a.active_workloads?.containers ?? 0,
      })),
      summary: {
        total: apps.length,
        running: apps.filter((a) => a.state === 'RUNNING').length,
        stopped: apps.filter((a) => a.state === 'STOPPED').length,
        upgrades_available: apps.filter((a) => a.upgrade_available).length,
      },
    });
  } catch (err) {
    logger.error('GET /apps failed', {
      truenas_method: 'app.query',
      error: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
});
