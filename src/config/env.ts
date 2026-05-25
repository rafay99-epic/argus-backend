/**
 * Environment validation.
 * Bun auto-loads .env, so we just read process.env and validate with Zod.
 */
import { z } from 'zod';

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

  // Auth (optional). If set, clients must send Authorization: Bearer <token>
  ARGUS_API_TOKEN: z.string().optional().default(''),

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
