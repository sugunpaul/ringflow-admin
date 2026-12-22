import "server-only";

import { tenantDb, type Workspace } from "@/lib/auth/workspace";
import type { MemberRole } from "@/lib/auth/permissions";
import type { AuditDoc } from "@/lib/db/schema";
import { userProfiles } from "@/lib/auth/users";

export interface TeamMember {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: MemberRole;
  status: "invited" | "active" | "inactive";
  permissions: string[];
  jobTitle: string | null;
  lastActiveAt: string | null;
  createdAt: string;
}

/** Members of the open organization only. */
export async function listTeam(ws: Workspace): Promise<TeamMember[]> {
  const t = await tenantDb(ws);
  const members = await t.find("organization_members", {}, { sort: { createdAt: 1 } });
  const profiles = await userProfiles(members.map((m) => m.userId));
  return members.map((m) => {
    const p = profiles.get(m.userId.toHexString());
    return {
      id: m._id.toHexString(),
      userId: m.userId.toHexString(),
      name: p?.fullName || p?.email || "Team member",
      email: p?.email ?? "",
      role: m.role,
      status: m.status,
      permissions: m.permissions ?? [],
      jobTitle: m.jobTitle,
      lastActiveAt: m.lastActiveAt?.toISOString() ?? null,
      createdAt: m.createdAt.toISOString(),
    };
  });
}

export interface Activity {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  summary: string;
  details: { changed?: string[] };
  created_at: string;
}

const toActivity = (a: AuditDoc): Activity => ({
  id: a._id.toHexString(),
  actor_id: a.actorId?.toHexString() ?? null,
  action: a.action,
  entity_type: a.entityType,
  summary: a.summary,
  details: a.details as { changed?: string[] },
  created_at: a.createdAt.toISOString(),
});

/** Recent audit entries by one member of the open organization. */
export async function getMemberActivity(ws: Workspace, userId: string, limit = 25): Promise<Activity[]> {
  const t = await tenantDb(ws);
  const member = (await t.find("organization_members", {}, { projection: { userId: 1 } })).find((m) => m.userId.toHexString() === userId);
  if (!member) return [];
  return (await t.find("audit_logs", { actorId: member.userId }, { sort: { createdAt: -1 }, limit })).map(toActivity);
}

/** Team managers see the organization's log; others only their own entries (tenant layer). */
export async function getRecentTeamActivity(ws: Workspace, limit = 15): Promise<Activity[]> {
  const t = await tenantDb(ws);
  return (await t.find("audit_logs", {}, { sort: { createdAt: -1 }, limit })).map(toActivity);
}
