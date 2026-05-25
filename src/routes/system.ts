import { Hono } from 'hono';
import { requireAuth } from '@/middleware/auth';
import { getSystemInfo } from '@/truenas/methods';
import { logger } from '@/utils/logger';

export const systemRoutes = new Hono();

systemRoutes.use('*', requireAuth);

/**
 * GET /system
 * Returns hostname, uptime, OS version, total memory, CPU model, load average.
 */
systemRoutes.get('/system', async (c) => {
  try {
    const info = await getSystemInfo();
    return c.json({
      hostname: info.hostname,
      version: info.version,
      uptime_seconds: info.uptime_seconds,
      uptime_human: info.uptime,
      cpu: {
        model: info.model,
        cores: info.cores,
        physical_cores: info.physical_cores,
        load_average: info.loadavg,
      },
      memory: {
        total_bytes: info.physmem,
      },
      boot_time: info.boottime,
      timezone: info.timezone,
      server_time: info.datetime,
    });
  } catch (err) {
    logger.error('GET /system failed', {
      truenas_method: 'system.info',
      error: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
});
