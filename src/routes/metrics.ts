import { Hono } from 'hono';
import { requireAuth } from '@/middleware/auth';
import { getReportingGraph } from '@/truenas/methods';

export const metricsRoutes = new Hono();

metricsRoutes.use('*', requireAuth);

/**
 * GET /metrics/:graph
 * Returns time-series data for a metric category.
 * Supported graphs: cpu, memory, load, interface.
 */
metricsRoutes.get('/metrics/:graph', async (c) => {
  const graph = c.req.param('graph');
  if (graph !== 'cpu' && graph !== 'memory' && graph !== 'load' && graph !== 'interface') {
    return c.json({ error: 'Unsupported graph. Use: cpu, memory, load, interface' }, 400);
  }
  const data = await getReportingGraph(graph);
  return c.json({ graph, data });
});
