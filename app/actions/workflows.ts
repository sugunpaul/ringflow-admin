"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";
import { actionFailure, authorizeAction, zodFailure } from "@/lib/auth/action";
import { isIdString, oid, toId } from "@/lib/db/ids";
import type { FormState } from "@/lib/form-state";
import { WORKFLOW_FIELD_NAMES, readWorkflowForm, workflowSchema } from "@/lib/validation/workflow";

function parseWorkflow(form: FormData) {
  const parsed = workflowSchema.safeParse(readWorkflowForm(form));
  if (parsed.success) return { ok: true as const, data: parsed.data };
  const failure = zodFailure(parsed.error);
  // Point config errors at the matching form fields.
  const fieldErrors: Record<string, string | undefined> = {};
  for (const [path, message] of Object.entries(failure.fieldErrors ?? {})) fieldErrors[WORKFLOW_FIELD_NAMES[path] ?? path] = message;
  return { ok: false as const, state: { ...failure, fieldErrors } };
}

function toFields(v: z.infer<typeof workflowSchema>) {
  return {
    name: v.name,
    description: v.description,
    isActive: v.isActive,
    priority: v.priority,
    phoneNumberId: oid(v.phoneNumberId),
    config: v.config,
  };
}

export async function createWorkflow(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorizeAction("manage_workflows");
  if (!auth.ok) return auth.state;
  const parsed = parseWorkflow(form);
  if (!parsed.ok) return parsed.state;

  let id: string;
  try {
    id = (await auth.tdb.insert("call_workflows", toFields(parsed.data))).toHexString();
  } catch (error) {
    return actionFailure(error, "create workflow");
  }
  revalidatePath("/app/call-automation");
  redirect(`/app/call-automation/${id}?saved=1`);
}

export async function updateWorkflow(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorizeAction("manage_workflows");
  if (!auth.ok) return auth.state;
  const id = form.get("workflowId");
  if (!isIdString(id)) return { status: "error", message: "This workflow wasn't found." };
  const parsed = parseWorkflow(form);
  if (!parsed.ok) return parsed.state;

  try {
    const doc = await auth.tdb.updateOne("call_workflows", { _id: toId(id) }, toFields(parsed.data));
    if (!doc) return { status: "error", message: "This workflow wasn't found." };
  } catch (error) {
    return actionFailure(error, "update workflow");
  }
  revalidatePath("/app/call-automation");
  revalidatePath(`/app/call-automation/${id}`);
  return { status: "success", message: "Workflow saved. Changes apply once a call provider is connected." };
}

export async function setWorkflowActive(form: FormData): Promise<void> {
  const auth = await authorizeAction("manage_workflows");
  if (!auth.ok) return;
  const id = form.get("workflowId");
  if (!isIdString(id)) return;
  try {
    await auth.tdb.updateOne("call_workflows", { _id: toId(id) }, { isActive: form.get("active") === "true" });
  } catch (error) {
    console.error("[workflows] toggle failed", error);
  }
  revalidatePath("/app/call-automation");
}

export async function deleteWorkflow(form: FormData): Promise<void> {
  const auth = await authorizeAction("manage_workflows");
  if (!auth.ok) return;
  const id = form.get("workflowId");
  if (!isIdString(id)) return;
  try {
    await auth.tdb.deleteOne("call_workflows", { _id: toId(id) });
  } catch (error) {
    console.error("[workflows] delete failed", error);
  }
  revalidatePath("/app/call-automation");
  redirect("/app/call-automation");
}
