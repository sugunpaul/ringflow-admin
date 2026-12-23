import "server-only";

import { ObjectId } from "mongodb";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { can, type MemberRole, type Permission } from "@/lib/auth/permissions";
import { getSessionUser } from "@/lib/auth/session";
import { getDb, organizationsCol } from "@/lib/db/mongodb";
import { TENANT_COLLECTIONS, type MemberDoc } from "@/lib/db/schema";
import { TenantDb, effectivePermissions } from "@/lib/db/tenant";

export { getSessionUser };

/** Remembers which of the user's organizations is open. Only a preference: it is checked against memberships. */
export const ACTIVE_ORG_COOKIE = "rf_active_org";

export interface WorkspaceOrganization {
  id: string;
  name: string;
  slug: string;
  isSample: boolean;
}

export interface Membership {
  id: string;
  role: MemberRole;
  jobTitle: string | null;
  organization: WorkspaceOrganization;
}

export interface Workspace {
  user: { id: string; email: string; fullName: string };
  memberships: Membership[];
  /** The open organization. Always one the user is an active member of. */
  org: WorkspaceOrganization;
  member: { id: string; role: MemberRole; permissions: readonly Permission[] };
}

/**
 * The signed-in user's organizations and the open one, from their own active
 * memberships. The organization is never taken from the URL or a form field.
 * Returns null when signed out; `org` is missing when the user belongs to no
 * active organization.
 */
export const getWorkspace = cache(async (): Promise<(Omit<Workspace, "org" | "member"> & Partial<Pick<Workspace, "org" | "member">>) | null> => {
  const user = await getSessionUser();
  if (!user) return null;

  const db = await getDb();
  // Identity-level lookup (the user's own memberships across organizations), before any tenant is chosen.
  const rows = await db
    .collection<MemberDoc>(TENANT_COLLECTIONS.organization_members)
    .find({ userId: new ObjectId(user.id), status: "active" })
    .sort({ createdAt: 1 })
    .toArray();
  // Organizations a Super Admin suspended are left out: their members lose workspace access.
  const orgs = await organizationsCol(db)
    .find({ _id: { $in: rows.map((r) => r.organizationId) }, status: { $ne: "suspended" } })
    .toArray();
  const orgById = new Map(orgs.map((o) => [o._id.toHexString(), o]));

  const valid = rows.filter((r) => orgById.has(r.organizationId.toHexString()));
  const memberships: Membership[] = valid.map((r) => {
    const o = orgById.get(r.organizationId.toHexString())!;
    return {
      id: r._id.toHexString(),
      role: r.role,
      jobTitle: r.jobTitle,
      organization: { id: o._id.toHexString(), name: o.name, slug: o.slug, isSample: o.isSample },
    };
  });
  if (memberships.length === 0) return { user, memberships };

  const preferred = (await cookies()).get(ACTIVE_ORG_COOKIE)?.value;
  const activeIndex = Math.max(0, memberships.findIndex((m) => m.organization.id === preferred));
  const active = memberships[activeIndex]!;
  const row = valid[activeIndex]!;
  return {
    user,
    memberships,
    org: active.organization,
    member: {
      id: active.id,
      role: active.role,
      permissions: effectivePermissions(row),
    },
  };
});

/** For pages and layouts: the workspace, or a redirect to login / no-access. */
export async function requireWorkspace(): Promise<Workspace> {
  const ws = await getWorkspace();
  if (!ws) redirect("/login");
  if (!ws.org || !ws.member) redirect("/no-access");
  return ws as Workspace;
}

/** The tenant-scoped data access for this workspace (one per request). */
export const tenantDb = cache(async (ws: Workspace): Promise<TenantDb> => {
  return new TenantDb(await getDb(), {
    orgId: new ObjectId(ws.org.id),
    userId: new ObjectId(ws.user.id),
    role: ws.member.role,
    permissions: ws.member.permissions,
  });
});

export function hasPermission(ws: Workspace, permission: Permission): boolean {
  return can(ws.member, permission);
}

export function isAdmin(ws: Workspace): boolean {
  return ws.member.role === "client_admin";
}
