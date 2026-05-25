import { Hono } from 'hono';
import { requireAuth } from '@/middleware/auth';
import { getReportingGraph } from '@/truenas/methods';
import { logger } from '@/utils/logger';

export const metricsRoutes = new Hono();

metricsRoutes.use('*', requireAuth);

const ALLOWED_GRAPHS = ['cpu', 'memory', 'load', 'interface'] as const;
type AllowedGraph = (typeof ALLOWED_GRAPHS)[number];

function isAllowedGraph(value: string): value is AllowedGraph {
  return (ALLOWED_GRAPHS as readonly string[]).includes(value);
}

/**
 * GET /metrics/:graph
 * Returns time-series data for a metric category.
 * Supported graphs: cpu, memory, load, interface.
 */
metricsRoutes.get('/metrics/:graph', async (c) => {
  const graph = c.req.param('graph');
  if (!isAllowedGraph(graph)) {
    return c.json({ error: `Unsupported graph. Use: ${ALLOWED_GRAPHS.join(', ')}` }, 400);
  }
  try {
    const data = await getReportingGraph(graph);
    return c.json({ graph, data });
  } catch (err) {
    logger.error('GET /metrics/:graph failed', {
      graph,
      truenas_method: 'reporting.netdata_get_data',
      error: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
});
