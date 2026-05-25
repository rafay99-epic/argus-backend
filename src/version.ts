/**
 * Build version, baked into the image at build time.
 *
 * The CI workflow sets `ARGUS_VERSION` from the commit count
 * (`0.0.<N>`). Locally, falls back to `dev`.
 *
 * `noPropertyAccessFromIndexSignature` in strict tsconfig requires
 * bracket access for `process.env.*` reads.
 */
export const ARGUS_VERSION: string = process.env['ARGUS_VERSION'] ?? 'dev';
