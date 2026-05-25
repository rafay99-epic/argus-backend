/**
 * Tiny structured logger. Levels: debug | info | warn | error.
 * Backend lifetime is short; we don't need pino-level features.
 */
import { env } from '@/config/env';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const threshold = LEVEL_ORDER[env.LOG_LEVEL];

function log(level: LogLevel, msg: string, ctx?: Record<string, unknown>): void {
  if (LEVEL_ORDER[level] < threshold) {
    return;
  }
  const ts = new Date().toISOString();
  const line = ctx
    ? `${ts} [${level.toUpperCase()}] ${msg} ${JSON.stringify(ctx)}`
    : `${ts} [${level.toUpperCase()}] ${msg}`;

  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  debug: (msg: string, ctx?: Record<string, unknown>): void => {
    log('debug', msg, ctx);
  },
  info: (msg: string, ctx?: Record<string, unknown>): void => {
    log('info', msg, ctx);
  },
  warn: (msg: string, ctx?: Record<string, unknown>): void => {
    log('warn', msg, ctx);
  },
  error: (msg: string, ctx?: Record<string, unknown>): void => {
    log('error', msg, ctx);
  },
};
