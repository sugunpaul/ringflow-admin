"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionFailure, authorizeAction, zodFailure } from "@/lib/auth/action";
import { oid, toId } from "@/lib/db/ids";
import type { FormState } from "@/lib/form-state";
import { objectId } from "@/lib/validation/ids";

const schema = z.object({
  callId: objectId(),
  callerName: z.string().trim().max(120, "Use 120 characters or fewer."),
  notes: z.string().trim().max(4000, "Use 4,000 characters or fewer."),
  assignedTo: z.union([objectId(), z.literal("")]).optional(),
});

/**
 * Updates a call's caller name, notes and (admins only) assignee. The tenant
 * layer limits staff to calls assigned to them with manage_calls and refuses
 * reassignment by staff.
 */
export async function updateCall(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorizeAction("manage_calls");
  if (!auth.ok) return auth.state;

  const parsed = schema.safeParse({
    callId: form.get("callId"),
    callerName: form.get("callerName") ?? "",
    notes: form.get("notes") ?? "",
    assignedTo: form.get("assignedTo") ?? undefined,
  });
  if (!parsed.success) return zodFailure(parsed.error);
  const { callId, callerName, notes, assignedTo } = parsed.data;

  const update: Record<string, unknown> = { callerName: callerName || null, notes: notes || null };
  if (auth.ws.member.role === "client_admin" && assignedTo !== undefined) update.assignedTo = oid(assignedTo);

  try {
    const doc = await auth.tdb.updateOne("calls", { _id: toId(callId) }, update);
    if (!doc) return { status: "error", message: "This call wasn't found, or you can't edit it." };
  } catch (error) {
    return actionFailure(error, "update call");
  }
  revalidatePath(`/app/calls/${callId}`);
  revalidatePath("/app/calls");
  return { status: "success", message: "Call updated." };
}
