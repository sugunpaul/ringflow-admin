/**
 * Typed access to public (browser-exposed) environment variables.
 *
 * Only variables prefixed with NEXT_PUBLIC_ are inlined into client bundles.
 * Next.js replaces `process.env.NEXT_PUBLIC_*` at build time, so each variable
 * must be referenced literally (no dynamic `process.env[key]` lookups).
 * Server-only settings (database, email) belong in lib/env.server.ts.
 */
export const env = {
  appName: process.env.NEXT_PUBLIC_APP_NAME ?? "RingFlow",
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3001",
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1",
  /** Marketing site (Phase 1), linked from the login page. */
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
} as const;

export type PublicEnv = typeof env;
