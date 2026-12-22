import "server-only";

import { MongoServerError } from "mongodb";
import { NextResponse } from "next/server";
import { can, type Permission } from "@/lib/auth/permissions";
import { getWorkspace, tenantDb, type Workspace } from "@/lib/auth/workspace";
import { InvalidRangeError } from "@/lib/data/metrics";
import { DatabaseNotConfiguredError } from "@/lib/db/mongodb";
import { TenantAccessError, type TenantDb } from "@/lib/db/tenant";

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export function apiError(status: 400 | 401 | 403 | 404 | 422 | 500 | 503, code: string, message: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: { code, message, ...extra } }, { status, headers: NO_STORE });
}

export function apiOk(body: unknown, init?: { status?: number; headers?: Record<string, string> }) {
  return NextResponse.json(body, { status: init?.status ?? 200, headers: { ...NO_STORE, ...init?.headers } });
}

type Authorized = { ok: true; ws: Workspace; tdb: TenantDb };
type Denied = { ok: false; response: NextResponse };

/**
 * First line of every API route. The organization is the caller's own open
 * membership; no route accepts an organization id from the request. Every
 * query then goes through the tenant layer, which scopes it to that
 * organization and applies the caller's role and permissions.
 */
export async function authorizeApi(required?: Permission | readonly Permission[]): Promise<Authorized | Denied> {
  try {
    const ws = await getWorkspace();
    if (!ws) return { ok: false, response: apiError(401, "unauthenticated", "Sign in to use this API.") };
    if (!ws.org || !ws.member) return { ok: false, response: apiError(403, "no_organization", "You aren't an active member of any organization.") };
    const workspace = ws as Workspace;
    if (required) {
      const list = typeof required === "string" ? [required] : required;
      if (!list.some((p) => can(workspace.member, p))) {
        return { ok: false, response: apiError(403, "forbidden", "You don't have permission for this.", { required: list }) };
      }
    }
    return { ok: true, ws: workspace, tdb: await tenantDb(workspace) };
  } catch (error) {
    return { ok: false, response: dbErrorResponse(error, "authorize") };
  }
}

export function searchParamsObject(url: string): Record<string, string> {
  return Object.fromEntries(new URL(url).searchParams.entries());
}

/** Maps errors thrown by the data layer to API responses without leaking internals. */
export function dbErrorResponse(error: unknown, scope: string): NextResponse {
  if (error instanceof DatabaseNotConfiguredError) return apiError(503, "not_configured", "The database isn't configured.");
  if (error instanceof TenantAccessError) return apiError(403, "forbidden", error.message);
  if (error instanceof InvalidRangeError) return apiError(422, "invalid_range", error.message);
  if (error instanceof MongoServerError && error.code === 121) return apiError(422, "invalid", "Some values aren't valid.");
  console.error(`[api] ${scope}`, error instanceof Error ? error.message : error);
  return apiError(500, "internal", "Something went wrong.");
}
