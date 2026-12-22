import "server-only";

/**
 * Server-only environment variables. Importing this file from a Client
 * Component fails the build (via the `server-only` package), which keeps
 * secrets out of browser bundles.
 */
function optional(name: string): string | undefined {
  const value = process.env[name];
  return value === undefined || value === "" ? undefined : value;
}

export const serverEnv = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  isProduction: process.env.NODE_ENV === "production",
  /** Internal URL for server-to-server calls (falls back to the public API URL). */
  internalApiUrl: optional("INTERNAL_API_URL") ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1",

  /** MongoDB connection string (same variable as Phase 1), e.g. mongodb://127.0.0.1:27017 or an Atlas mongodb+srv:// URI. */
  mongodbUri: optional("MONGODB_URI"),
  /** Database name. Defaults to "ringflow", shared with Phase 1. */
  mongodbDb: optional("MONGODB_DB") ?? "ringflow",

  /** SMTP connection URL for transactional email. Without it, development prints email links to the console. */
  smtpUrl: optional("SMTP_URL"),
  mailFrom: optional("MAIL_FROM"),
} as const;
