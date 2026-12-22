# RingFlow client workspace (`ringflow-admin`)

The Client Admin and Client Staff dashboard, served at `/app/*` on port 3001. It uses Next.js 16 and MongoDB, the same database as the Phase 1 website. Accounts live in the shared `users` collection. Every organization's data is isolated by the tenant layer in `lib/db/tenant.ts`.

## Quick start (local demo)

```bash
cp .env.example .env.local        # MONGODB_URI=mongodb://127.0.0.1:27017 is already set
npm run db:local                  # terminal 1: local MongoDB, data kept in .data/mongodb
npm run seed:demo                 # terminal 2: creates the two demo organizations
npm run dev                       # then open http://localhost:3001
```

`npm run db:local` needs nothing installed: `mongodb-memory-server` downloads `mongod` the first time it runs. To use your own MongoDB or Atlas instead, set `MONGODB_URI` (and optionally `MONGODB_DB`, which defaults to `ringflow`). The app creates the collections, validators and indexes on first use.

The seed creates **Sunrise Hotel** and **Green Valley Resorts**, each with one Client Admin and two staff logins. Everything it creates is labelled SAMPLE DATA. On a localhost database the seed uses a default demo password and prints it. For any other database, set `DEMO_USER_PASSWORD`. Add `-- --reset` to recreate the organizations. The seed refuses to run in production.

| Organization | Client Admin | Staff |
|---|---|---|
| Sunrise Hotel | `sunrise.admin@example.com` | `sunrise.frontdesk@example.com` (default permissions), `sunrise.reservations@example.com` (adds Manage Calls, Manage WhatsApp, View Reports, Manage Team) |
| Green Valley Resorts | `greenvalley.admin@example.com` | `greenvalley.guestservices@example.com` (default permissions), `greenvalley.events@example.com` (enquiries only) |

## Email

Verification, password-reset and invitation links are single-use tokens stored hashed in `workspace_auth_tokens`. In development without `SMTP_URL`, the links are printed in the `npm run dev` terminal. In production, `SMTP_URL` and `MAIL_FROM` are required.

| Link | Route | Lifetime |
|---|---|---|
| Verify email | `/auth/verify?token=` | 24 hours |
| Reset password | `/update-password?token=` | 1 hour |
| Invitation (choose a password) | `/update-password?token=` | 7 days |

Sessions are random tokens. Only a hash is stored, in `workspace_sessions` (14 days, TTL index), and the browser keeps the token in the httpOnly `rf_ws_session` cookie. This cookie is separate from Phase 1's `rf_session`.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js on port 3001 |
| `npm run db:local` | Local MongoDB on `127.0.0.1:27017` |
| `npm run seed:demo` | Creates the demo organizations and logins |
| `npm run typecheck` | Generates route types, then runs `tsc` |
| `npm run test:tenancy` | Starts a throwaway MongoDB, generates both demo organizations and runs the multi-tenant security tests against the tenant layer |
| `npm run check` | Typecheck, lint and tenancy tests |

## How tenant isolation works

MongoDB has no row-level security, so the application enforces isolation in one place and the database adds what checks it can:

- **One gateway.** All tenant data goes through `TenantDb` (`lib/db/tenant.ts`). An ESLint rule fails the build if code outside `lib/db` and `lib/auth` imports the raw collections.
- **Organization from the session only.** `TenantDb` is built from the signed-in user's own **active** membership (`lib/auth/workspace.ts`). It adds `organizationId` to every find, count, aggregate, update and delete. The organization is never taken from the URL, a form or a request body, and a filter that names another organization still returns nothing.
- **Role scopes**, the equivalent of RLS policies. Staff see only calls and enquiries assigned to them, and only WhatsApp messages linked to those. Billing needs Manage Billing, integrations need Manage Integrations, and workflows and greetings need Manage Workflows. Reports read organization-wide only after a View Reports check.
- **Write allow-lists**, the equivalent of column grants. Each collection lists the fields a user may write. `organizationId`, connection status, demo flags, approval status, billing documents and audit entries are never writable.
- **Guards**, the equivalent of triggers:
  - Members can't change their own role, permissions or status.
  - Staff managers can't touch admins or grant sensitive permissions, and can only grant permissions they hold.
  - An organization always keeps one active admin.
  - Only admins reassign records.
  - Linked records (calls, phone numbers, tickets, assignees) must belong to the same organization.
  - Template approval is set only by the provider, and editing an approved template sends it back to draft.
  - Customers can only reopen or close tickets.
- **Aggregations** can't use `$lookup`, `$unionWith`, `$graphLookup`, `$out`, `$merge` or `$documents` at any depth.
- **Database validators** require `organizationId` on every tenant document. They also reject a demo provider or sample number marked `live`, even when written directly.
- **Audit log.** Changes to members, settings, workflows, templates, integrations, calls and enquiries are recorded automatically.
- **Secrets.** Provider credentials have their own collection, `integration_credentials`, that tenant code can't reach.

## API (`/api/v1`)

All routes use the session cookie and return JSON with `Cache-Control: private, no-store`. Status codes: 401 when signed out, 403 without permission, and 404 for records in another organization, which look the same as missing ones.

| Method | Route | Permission |
|---|---|---|
| GET | `/api/v1/me` | any member |
| GET | `/api/v1/dashboard/summary?range=` | any member (staff see their own records' figures) |
| GET | `/api/v1/calls?q=&status=&number=&from=&to=&page=` | View or Manage Calls |
| GET | `/api/v1/enquiries?q=&status=&source=&page=` | View or Manage Enquiries |
| GET / PATCH | `/api/v1/enquiries/:id` | View or Manage Enquiries / Manage Enquiries (`status`, `notes`, `follow_up_date`; admins also `assigned_to`) |
| GET | `/api/v1/whatsapp/messages?range=&status=&direction=&q=&page=` | View or Manage WhatsApp |
| GET | `/api/v1/reports/export?kind=daily\|staff\|templates&range=` | View Reports (CSV) |
