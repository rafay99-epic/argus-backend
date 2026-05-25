/**
 * Optional bearer token auth.
 *
 * If `ARGUS_API_TOKEN` is unset, this middleware is a no-op. This is useful
 * for local dev and for deployments that gate access at the network layer
 * (e.g. inside a Tailscale tailnet).
 *
 * If set, clients must send `Authorization: Bearer <token>`. The comparison
 * uses a constant-time check to avoid leaking the token via response timing.
 */
import { timingSafeEqual } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import { env } from '@/config/env';

const UNAUTHORIZED_BODY = { error: 'Unauthorized' } as const;

/** Constant-time string equality. Returns false for length mismatches. */
function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Still do a dummy comparison of equal-length buffers so the timing
    // does not reveal whether the length matched.
    timingSafeEqual(bufA, bufA);
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

export const requireAuth: MiddlewareHandler = async (c, next) => {
  if (!env.ARGUS_API_TOKEN) {
    return next();
  }
  const header = c.req.header('Authorization') ?? '';
  const expected = `Bearer ${env.ARGUS_API_TOKEN}`;
  if (!constantTimeEqual(header, expected)) {
    return c.json(UNAUTHORIZED_BODY, 401);
  }
  return next();
};
