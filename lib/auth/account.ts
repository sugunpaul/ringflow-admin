import "server-only";

import type { ObjectId } from "mongodb";
import { getDb } from "@/lib/db/mongodb";
import { TENANT_COLLECTIONS, type AuditDoc, type MemberDoc } from "@/lib/db/schema";

/**
 * Identity-level membership updates for the signed-in user only (the user id
 * always comes from a verified session or a consumed email token).
 */

/** Activates the user's pending invitations. Called after sign-in and after accepting an invite link. */
export async function acceptInvitations(userId: ObjectId): Promise<number> {
  const db = await getDb();
  const r = await db
    .collection<MemberDoc>(TENANT_COLLECTIONS.organization_members)
    .updateMany({ userId, status: "invited" }, { $set: { status: "active", updatedAt: new Date() } });
  return r.modifiedCount;
}

/** Stamps last_active_at and writes a sign-in entry to each organization's activity log. */
export async function recordSignIn(userId: ObjectId): Promise<void> {
  const db = await getDb();
  const members = db.collection<MemberDoc>(TENANT_COLLECTIONS.organization_members);
  const active = await members.find({ userId, status: "active" }, { projection: { organizationId: 1 } }).toArray();
  if (!active.length) return;
  const now = new Date();
  await members.updateMany({ userId, status: "active" }, { $set: { lastActiveAt: now } });
  await db.collection<Omit<AuditDoc, "_id">>(TENANT_COLLECTIONS.audit_logs).insertMany(
    active.map((m) => ({
      organizationId: m.organizationId,
      actorId: userId,
      action: "session.sign_in",
      entityType: "organization_members",
      entityId: m._id,
      summary: "Signed in",
      details: {},
      createdAt: now,
    })),
  );
}
