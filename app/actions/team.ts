"use server";

import type { ObjectId } from "mongodb";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionFailure, authorizeAction, isDuplicateKey, zodFailure } from "@/lib/auth/action";
import { ALL_PERMISSIONS, SENSITIVE_PERMISSIONS, isPermission, type Permission } from "@/lib/auth/permissions";
import { issueToken } from "@/lib/auth/tokens";
import { createInvitedUser, deleteUnusedInvitedUser, findUserByEmail } from "@/lib/auth/users";
import { toId } from "@/lib/db/ids";
import { env } from "@/lib/env";
import type { FormState } from "@/lib/form-state";
import { sendAccountEmail } from "@/lib/mail";
import { emailSchema } from "@/lib/validation/auth";
import { objectId } from "@/lib/validation/ids";

const roleSchema = z.enum(["client_admin", "client_staff"]);

/**
 * The permissions a manager may hand out. Admins: any. Staff with
 * manage_team: non-sensitive ones they hold themselves. The tenant layer
 * enforces the same rule; this only gives a clearer error first.
 */
function grantable(actor: { role: string; permissions: readonly Permission[] }): readonly Permission[] {
  if (actor.role === "client_admin") return ALL_PERMISSIONS;
  return actor.permissions.filter((p) => !SENSITIVE_PERMISSIONS.includes(p));
}

function readPermissions(form: FormData): Permission[] {
  return [...new Set(form.getAll("permissions").map(String).filter(isPermission))];
}

const inviteSchema = z.object({
  email: emailSchema,
  fullName: z.string().trim().min(1, "Enter their name.").max(120, "Use 120 characters or fewer."),
  jobTitle: z.string().trim().max(80, "Use 80 characters or fewer."),
  role: roleSchema,
});

export async function inviteMember(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorizeAction("manage_team");
  if (!auth.ok) return auth.state;
  const { ws, tdb } = auth;

  const parsed = inviteSchema.safeParse({
    email: form.get("email"),
    fullName: form.get("fullName"),
    jobTitle: form.get("jobTitle") ?? "",
    role: form.get("role") ?? "client_staff",
  });
  if (!parsed.success) return zodFailure(parsed.error);
  const { email, fullName, jobTitle, role } = parsed.data;
  const permissions = role === "client_admin" ? [] : readPermissions(form);

  if (role === "client_admin" && ws.member.role !== "client_admin") {
    return { status: "error", message: "Only Client Admins can invite another Client Admin." };
  }
  if (permissions.some((p) => !grantable(ws.member).includes(p))) {
    return { status: "error", message: "You can only grant permissions you're allowed to give." };
  }

  let createdUserId: ObjectId | null = null;
  try {
    const seats = await tdb.teamSeats();
    if (seats.limit !== null && seats.used >= seats.limit) {
      return { status: "error", message: `Your plan allows ${seats.limit} team members. Deactivate someone or upgrade your plan.` };
    }

    const existing = await findUserByEmail(email);
    const userId = existing?._id ?? (createdUserId = await createInvitedUser(email, fullName, ws.org.name));

    // The tenant layer checks manage_team, refuses self-invites, admin roles
    // for non-admins and sensitive permissions, exactly as for any other change.
    await tdb.insert("organization_members", { userId, role, status: "invited", permissions, jobTitle: jobTitle || null });

    if (createdUserId) {
      const token = await issueToken(createdUserId, "invite");
      const link = new URL(`/update-password?token=${encodeURIComponent(token)}`, env.appUrl).toString();
      await sendAccountEmail("invite", { email, name: fullName }, link, `${ws.user.fullName || "Your team"} invited you to ${ws.org.name}.`);
    }
  } catch (error) {
    if (createdUserId) await deleteUnusedInvitedUser(createdUserId).catch(() => {});
    if (isDuplicateKey(error)) return { status: "error", message: "That person is already in your team." };
    return actionFailure(error, "invite member");
  }

  revalidatePath("/app/team");
  return {
    status: "success",
    message: createdUserId
      ? `Invitation sent to ${email}.`
      : `${email} already has a RingFlow account. They'll join ${ws.org.name} next time they log in.`,
  };
}

const updateSchema = z.object({
  memberId: objectId(),
  role: roleSchema,
  status: z.enum(["active", "inactive", "invited"]),
  jobTitle: z.string().trim().max(80, "Use 80 characters or fewer."),
});

export async function updateMember(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorizeAction("manage_team");
  if (!auth.ok) return auth.state;
  const { ws, tdb } = auth;

  const parsed = updateSchema.safeParse({
    memberId: form.get("memberId"),
    role: form.get("role"),
    status: form.get("status"),
    jobTitle: form.get("jobTitle") ?? "",
  });
  if (!parsed.success) return zodFailure(parsed.error);
  const { memberId, role, status, jobTitle } = parsed.data;

  try {
    const target = await tdb.findOne("organization_members", { _id: toId(memberId) });
    if (!target) return { status: "error", message: "This team member wasn't found." };
    if (target.userId.toHexString() === ws.user.id) return { status: "error", message: "You can't change your own role, permissions or status." };
    if (ws.member.role !== "client_admin" && (target.role === "client_admin" || role === "client_admin")) {
      return { status: "error", message: "Only Client Admins can manage Client Admins." };
    }
    const requested = role === "client_admin" ? [] : readPermissions(form);
    const added = requested.filter((p) => !target.permissions.includes(p));
    if (added.some((p) => !grantable(ws.member).includes(p))) {
      return { status: "error", message: "Only Client Admins can grant sensitive permissions, and you can only grant permissions you hold." };
    }
    // An invitation stays pending until accepted; it can only be cancelled (deactivated).
    const nextStatus = target.status === "invited" && status === "active" ? "invited" : status;
    const doc = await tdb.updateOne("organization_members", { _id: target._id }, { role, status: nextStatus, permissions: requested, jobTitle: jobTitle || null });
    if (!doc) return { status: "error", message: "This team member wasn't found." };
  } catch (error) {
    return actionFailure(error, "update member");
  }
  revalidatePath("/app/team");
  revalidatePath(`/app/team/${memberId}`);
  return { status: "success", message: "Team member updated." };
}
