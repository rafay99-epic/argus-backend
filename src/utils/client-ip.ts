/**
 * Determine the real client IP for rate limiting and logging.
 *
 * - When `TRUST_PROXY` is false, we use the socket address that Bun
 *   exposes on the request. This is correct for direct deployments.
 *
 * - When `TRUST_PROXY` is true, we honour the first IP in
 *   `X-Forwarded-For`, falling back to `X-Real-IP`. Operators must
 *   only enable this when the service sits behind a trusted reverse
 *   proxy that strips inbound forwarding headers and sets its own;
 *   otherwise a client could spoof any IP it wanted by setting the
 *   header itself.
 *
 * The function takes a structurally-typed argument so it can be used
 * with both Hono's `Context` and other middleware contexts (e.g.
 * hono-rate-limiter) whose generics differ.
 */
import { env } from '@/config/env';

interface ContextLike {
  req: {
    header: (name: string) => string | undefined;
    raw: Request;
  };
}

const UNKNOWN_IP = 'unknown';

export function getClientIp(c: ContextLike): string {
  if (env.TRUST_PROXY) {
    const forwardedFor = c.req.header('x-forwarded-for');
    if (forwardedFor) {
      const first = forwardedFor.split(',')[0]?.trim();
      if (first) {
        return first;
      }
    }
    const realIp = c.req.header('x-real-ip');
    if (realIp) {
      return realIp;
    }
  }
  // Bun puts the remote address on the underlying request via the
  // `Bun.serve` server context. We read it through a defensive cast
  // because the standard `Request` type does not expose this.
  const rawAny = c.req.raw as unknown as { socket?: { remoteAddress?: string } };
  return rawAny.socket?.remoteAddress ?? UNKNOWN_IP;
}
