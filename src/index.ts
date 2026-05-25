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
import { secureHeaders } from 'hono/secure-headers';
import { env, getCorsOrigins } from '@/config/env';
import { logger } from '@/utils/logger';
import { truenas } from '@/truenas/client';
import { healthRoutes } from '@/routes/health';
import { systemRoutes } from '@/routes/system';
import { poolsRoutes } from '@/routes/pools';
import { appsRoutes } from '@/routes/apps';
import { metricsRoutes } from '@/routes/metrics';

const app = new Hono();

const corsOrigins = getCorsOrigins();

// Middleware
app.use(
  '*',
  cors({
    origin: corsOrigins,
    allowMethods: ['GET', 'OPTIONS'],
    allowHeaders: ['Authorization', 'Content-Type'],
    maxAge: 600,
  }),
);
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
 * stack is always logged.
 */
app.onError((err, c) => {
  logger.error('Unhandled error', {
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
    host: env.HOST,
    port: env.PORT,
    truenas: env.TRUENAS_HOST,
    cors: corsOrigins,
    nodeEnv: env.NODE_ENV,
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
