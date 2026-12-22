import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/**
 * Tenant isolation: MongoDB has no row-level security, so all tenant data must
 * go through lib/db/tenant.ts (TenantDb). Only lib/db (the data layer) and
 * lib/auth (identity, sessions, memberships) may open raw collections.
 */
const RAW_DB_ACCESS = {
  paths: [
    {
      name: "@/lib/db/mongodb",
      importNames: ["getDb", "usersCol", "organizationsCol", "sessionsCol", "authTokensCol", "countersCol", "nextSequence"],
      message: "Read and write tenant data through TenantDb (tenantDb(ws) / authorizeAction().tdb), not raw collections.",
    },
    { name: "mongodb", importNames: ["MongoClient"], message: "Use getDb() inside lib/db only." },
  ],
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // `const { dropped: _dropped, ...rest } = row` is the idiomatic way to omit a field.
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true }],
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    ignores: ["lib/db/**", "lib/auth/**", "scripts/**"],
    rules: { "no-restricted-imports": ["error", RAW_DB_ACCESS] },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".data/**",
  ]),
]);

export default eslintConfig;
