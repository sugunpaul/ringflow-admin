import "server-only";

import type { ZodError } from "zod";
import { can, type Permission } from "@/lib/auth/permissions";
import { getWorkspace, tenantDb, type Workspace } from "@/lib/auth/workspace";
import { DatabaseNotConfiguredError } from "@/lib/db/mongodb";
import { TenantAccessError, type TenantDb } from "@/lib/db/tenant";
import { FORBIDDEN_MESSAGE, GENERIC_ERROR_MESSAGE, NOT_CONFIGURED_MESSAGE, type FieldErrors, type FormState } from "@/lib/form-state";

type Authorized = { ok: true; ws: Workspace; tdb: TenantDb };
type Denied = { ok: false; state: Extract<FormState, { status: "error" }> };

/**
 * First line of every Server Action. Re-reads the session (never trusts the
 * caller), resolves the organization from the user's own membership, and
 * checks the permission. The organization used by the action comes from here,
 * never from form data; the tenant layer enforces it again on every query.
 */
export async function authorizeAction(required?: Permission | { adminOnly: true }): Promise<Authorized | Denied> {
  try {
    const ws = await getWorkspace();
    if (!ws) return { ok: false, state: { status: "error", message: "Your session has ended. Please log in again." } };
    if (!ws.org || !ws.member) return { ok: false, state: { status: "error", message: FORBIDDEN_MESSAGE } };
    const workspace = ws as Workspace;
    if (required) {
      const allowed = typeof required === "string" ? can(workspace.member, required) : workspace.member.role === "client_admin";
      if (!allowed) return { ok: false, state: { status: "error", message: FORBIDDEN_MESSAGE } };
    }
    return { ok: true, ws: workspace, tdb: await tenantDb(workspace) };
  } catch (error) {
    return { ok: false, state: actionFailure(error, "authorize") };
  }
}

/** Maps an error from a write to a safe, user-facing state; details go to the server log only. */
export function actionFailure(error: unknown, scope: string): Extract<FormState, { status: "error" }> {
  if (error instanceof DatabaseNotConfiguredError) return { status: "error", message: NOT_CONFIGURED_MESSAGE };
  if (error instanceof TenantAccessError) return { status: "error", message: error.message || FORBIDDEN_MESSAGE };
  const mongo = error as { code?: number; message?: string } | null;
  if (mongo?.code === 11000) return { status: "error", message: "That already exists. Use a different name." };
  if (mongo?.code === 121) return { status: "error", message: "Some values aren't valid. Check the form and try again." };
  console.error(`[action] ${scope} failed`, mongo?.message ?? error);
  return { status: "error", message: GENERIC_ERROR_MESSAGE };
}

export const isDuplicateKey = (error: unknown) => (error as { code?: number } | null)?.code === 11000;

export function zodFailure(error: ZodError): Extract<FormState, { status: "error" }> {
  const fieldErrors: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return { status: "error", message: "Please correct the highlighted fields.", fieldErrors };
}
