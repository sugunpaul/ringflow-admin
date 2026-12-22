"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actionFailure, authorizeAction, zodFailure } from "@/lib/auth/action";
import { isIdString, oid, toId } from "@/lib/db/ids";
import type { FormState } from "@/lib/form-state";
import { enquiryFieldsSchema, readEnquiryForm } from "@/lib/validation/enquiry";

/**
 * Staff with manage_enquiries may update enquiries assigned to them; only
 * admins can change the assignee (both enforced by the tenant layer).
 */
export async function updateEnquiry(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorizeAction("manage_enquiries");
  if (!auth.ok) return auth.state;

  const id = form.get("enquiryId");
  const parsed = enquiryFieldsSchema.safeParse(readEnquiryForm(form));
  if (!isIdString(id)) return { status: "error", message: "This enquiry wasn't found." };
  if (!parsed.success) return zodFailure(parsed.error);
  const v = parsed.data;

  const update: Record<string, unknown> = {
    customerName: v.customerName,
    phone: v.phone,
    email: v.email,
    source: v.source,
    status: v.status,
    notes: v.notes,
    followUpDate: v.followUpDate,
  };
  if (auth.ws.member.role === "client_admin" && v.assignedTo !== undefined) update.assignedTo = oid(v.assignedTo);

  try {
    const doc = await auth.tdb.updateOne("enquiries", { _id: toId(id) }, update);
    if (!doc) return { status: "error", message: "This enquiry wasn't found, or it isn't assigned to you." };
  } catch (error) {
    return actionFailure(error, "update enquiry");
  }
  revalidatePath(`/app/enquiries/${id}`);
  revalidatePath("/app/enquiries");
  return { status: "success", message: "Enquiry saved." };
}

/** New enquiry in the open organization. Staff-created enquiries are assigned to themselves (tenant layer). */
export async function createEnquiry(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorizeAction("manage_enquiries");
  if (!auth.ok) return auth.state;
  const parsed = enquiryFieldsSchema.safeParse(readEnquiryForm(form));
  if (!parsed.success) return zodFailure(parsed.error);
  const v = parsed.data;

  let id: string;
  try {
    const _id = await auth.tdb.insert("enquiries", {
      customerName: v.customerName,
      phone: v.phone,
      email: v.email,
      source: v.source,
      status: v.status,
      notes: v.notes,
      followUpDate: v.followUpDate,
      assignedTo: oid(v.assignedTo),
    });
    id = _id.toHexString();
  } catch (error) {
    return actionFailure(error, "create enquiry");
  }
  revalidatePath("/app/enquiries");
  redirect(`/app/enquiries/${id}`);
}
