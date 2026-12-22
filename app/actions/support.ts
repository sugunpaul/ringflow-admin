"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { actionFailure, authorizeAction, zodFailure } from "@/lib/auth/action";
import { oid, toId } from "@/lib/db/ids";
import type { FormState } from "@/lib/form-state";
import { objectId } from "@/lib/validation/ids";
import { TICKET_CATEGORIES, TICKET_PRIORITIES } from "@/lib/validation/support";

const ticketSchema = z.object({
  subject: z.string().trim().min(3, "Use at least 3 characters.").max(160, "Use 160 characters or fewer."),
  description: z.string().trim().min(1, "Describe the problem.").max(5000, "Use 5,000 characters or fewer."),
  category: z.enum(TICKET_CATEGORIES, "Choose a category."),
  priority: z.enum(TICKET_PRIORITIES, "Choose a priority."),
});

/** Any member can open a ticket for their organization. Status, number and author are set by the tenant layer. */
export async function createTicket(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorizeAction();
  if (!auth.ok) return auth.state;
  const parsed = ticketSchema.safeParse({
    subject: form.get("subject") ?? "",
    description: form.get("description") ?? "",
    category: form.get("category"),
    priority: form.get("priority"),
  });
  if (!parsed.success) return zodFailure(parsed.error);
  let id: string;
  try {
    id = (await auth.tdb.insert("support_tickets", parsed.data)).toHexString();
  } catch (error) {
    return actionFailure(error, "create ticket");
  }
  revalidatePath("/app/support");
  redirect(`/app/support/${id}`);
}

const replySchema = z.object({
  ticketId: objectId(),
  body: z.string().trim().min(1, "Write a reply.").max(5000, "Use 5,000 characters or fewer."),
});

export async function replyToTicket(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorizeAction();
  if (!auth.ok) return auth.state;
  const parsed = replySchema.safeParse({ ticketId: form.get("ticketId"), body: form.get("body") ?? "" });
  if (!parsed.success) return zodFailure(parsed.error);
  try {
    // authorId and authorType ("customer") are set by the tenant layer.
    await auth.tdb.insert("support_replies", {
      ticketId: oid(parsed.data.ticketId),
      authorName: auth.ws.user.fullName.slice(0, 120),
      body: parsed.data.body,
    });
  } catch (error) {
    return actionFailure(error, "reply to ticket");
  }
  revalidatePath(`/app/support/${parsed.data.ticketId}`);
  revalidatePath("/app/support");
  return { status: "success", message: "Reply sent." };
}

const updateSchema = z.object({
  ticketId: objectId(),
  priority: z.enum(TICKET_PRIORITIES, "Choose a priority."),
  status: z.enum(["keep", "open", "closed"]),
});

/** Members can change priority and close or reopen. Other statuses belong to the support team (tenant layer). */
export async function updateTicket(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorizeAction();
  if (!auth.ok) return auth.state;
  const parsed = updateSchema.safeParse({ ticketId: form.get("ticketId"), priority: form.get("priority"), status: form.get("status") ?? "keep" });
  if (!parsed.success) return zodFailure(parsed.error);
  const update: Record<string, string> = { priority: parsed.data.priority };
  if (parsed.data.status !== "keep") update.status = parsed.data.status;
  try {
    const doc = await auth.tdb.updateOne("support_tickets", { _id: toId(parsed.data.ticketId) }, update);
    if (!doc) return { status: "error", message: "This ticket wasn't found." };
  } catch (error) {
    return actionFailure(error, "update ticket");
  }
  revalidatePath(`/app/support/${parsed.data.ticketId}`);
  revalidatePath("/app/support");
  return { status: "success", message: "Ticket updated." };
}
