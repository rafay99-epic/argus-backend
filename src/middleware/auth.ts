/**
 * Optional bearer token auth.
 *
 * If ARGUS_API_TOKEN is unset, this middleware is a no-op (useful for local dev
 * inside Tailscale where access control is the tailnet itself).
 *
 * If set, clients must send `Authorization: Bearer <token>`.
 */
import type { MiddlewareHandler } from 'hono';
import { env } from '@/config/env';

export const requireAuth: MiddlewareHandler = async (c, next) => {
  if (!env.ARGUS_API_TOKEN) {
    return next();
  }
  const header = c.req.header('Authorization');
  const expected = `Bearer ${env.ARGUS_API_TOKEN}`;
  if (header !== expected) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  return next();
};
