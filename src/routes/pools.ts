import { Hono } from 'hono';
import { requireAuth } from '@/middleware/auth';
import { getPools } from '@/truenas/methods';

export const poolsRoutes = new Hono();

poolsRoutes.use('*', requireAuth);

/**
 * GET /pools
 * Returns all storage pools with health, capacity, and scan status.
 */
poolsRoutes.get('/pools', async (c) => {
  const pools = await getPools();
  return c.json({
    pools: pools.map((p) => ({
      id: p.id,
      name: p.name,
      status: p.status,
      healthy: p.healthy,
      size_bytes: p.size,
      allocated_bytes: p.allocated,
      free_bytes: p.free,
      fragmentation: p.fragmentation,
      usage_percent: p.size && p.allocated ? Math.round((p.allocated / p.size) * 100) : null,
      scan: p.scan
        ? {
            state: p.scan.state,
            errors: p.scan.errors,
            end_time: p.scan.end_time,
          }
        : null,
    })),
  });
});
