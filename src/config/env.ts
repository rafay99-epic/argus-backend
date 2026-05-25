/**
 * Environment validation.
 * Bun auto-loads .env, so we just read process.env and validate with Zod.
 */
import { z } from 'zod';

const MIN_TOKEN_LENGTH = 16;

const EnvSchema = z.object({
  // TrueNAS connection
  TRUENAS_HOST: z.string().min(1, 'TRUENAS_HOST is required'),
  TRUENAS_API_KEY: z.string().min(1, 'TRUENAS_API_KEY is required'),
  TRUENAS_USE_SSL: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v === 'true'),

  // Backend server
  PORT: z
    .string()
    .optional()
    .default('4000')
    .transform((v) => Number.parseInt(v, 10))
    .pipe(z.number().int().positive()),
  HOST: z.string().optional().default('0.0.0.0'),

  /**
   * Optional bearer token. If set, clients must send
   * `Authorization: Bearer <token>` on every protected route.
   * Must be at least 16 characters to be accepted.
   */
  ARGUS_API_TOKEN: z
    .string()
    .optional()
    .default('')
    .refine(
      (v) => v === '' || v.length >= MIN_TOKEN_LENGTH,
      `ARGUS_API_TOKEN must be at least ${String(MIN_TOKEN_LENGTH)} characters when set`,
    ),

  /**
   * CORS allowed origins. Comma-separated list, or `*` for any origin.
   * Defaults to `*` because the typical deployment is on a private
   * network. Tighten this in any deployment that is reachable from
   * untrusted networks.
   */
  CORS_ORIGIN: z.string().optional().default('*'),

  // Logging / environment
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).optional().default('info'),
  NODE_ENV: z.enum(['development', 'production', 'test']).optional().default('production'),
});

export type Env = z.infer<typeof EnvSchema>;

function parseEnv(): Env {
  const result = EnvSchema.safeParse(process.env);
  if (!result.success) {
    console.error('Invalid environment variables:');
    for (const issue of result.error.issues) {
      console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
    }
    process.exit(1);
  }
  return result.data;
}

export const env = parseEnv();

/** Parsed CORS origins. `*` means "any". */
export function getCorsOrigins(): string[] | '*' {
  if (env.CORS_ORIGIN.trim() === '*') {
    return '*';
  }
  return env.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0);
}
