"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actionFailure, authorizeAction, isDuplicateKey, zodFailure } from "@/lib/auth/action";
import { isIdString, toId } from "@/lib/db/ids";
import type { FormState } from "@/lib/form-state";
import { readTemplateForm, templateSchema } from "@/lib/validation/template";

const DUPLICATE: FormState = { status: "error", message: "A template with this name and language already exists.", fieldErrors: { name: "Choose a different name." } };

export async function createTemplate(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorizeAction("manage_whatsapp");
  if (!auth.ok) return auth.state;
  const parsed = templateSchema.safeParse(readTemplateForm(form));
  if (!parsed.success) return zodFailure(parsed.error);

  let id: string;
  try {
    id = (await auth.tdb.insert("whatsapp_templates", parsed.data)).toHexString();
  } catch (error) {
    if (isDuplicateKey(error)) return DUPLICATE;
    return actionFailure(error, "create template");
  }
  revalidatePath("/app/whatsapp-templates");
  redirect(`/app/whatsapp-templates/${id}?saved=1`);
}

export async function updateTemplate(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorizeAction("manage_whatsapp");
  if (!auth.ok) return auth.state;
  const id = form.get("templateId");
  if (!isIdString(id)) return { status: "error", message: "This template wasn't found." };
  const parsed = templateSchema.safeParse(readTemplateForm(form));
  if (!parsed.success) return zodFailure(parsed.error);

  // An approved template keeps its status unless the business pauses it; the
  // form's "Keep" option submits "draft". Editing its content sends it back to
  // draft (tenant layer).
  const { status, ...content } = parsed.data;
  try {
    const current = await auth.tdb.findOne("whatsapp_templates", { _id: toId(id) });
    if (!current) return { status: "error", message: "This template wasn't found." };
    const providerOwned = current.status === "approved" || current.status === "rejected";
    const update = providerOwned && status === "draft" ? content : { ...content, status };
    const saved = await auth.tdb.updateOne("whatsapp_templates", { _id: current._id }, update);
    if (!saved) return { status: "error", message: "This template wasn't found." };
    revalidatePath("/app/whatsapp-templates");
    revalidatePath(`/app/whatsapp-templates/${id}`);
    const nowDraft = providerOwned && saved.status === "draft";
    return {
      status: "success",
      message: nowDraft ? "Template saved. Because the content changed, it's back in draft and needs approval again." : "Template saved.",
    };
  } catch (error) {
    if (isDuplicateKey(error)) return DUPLICATE;
    return actionFailure(error, "update template");
  }
}

export async function deleteTemplate(form: FormData): Promise<void> {
  const auth = await authorizeAction("manage_whatsapp");
  if (!auth.ok) return;
  const id = form.get("templateId");
  if (!isIdString(id)) return;
  try {
    await auth.tdb.deleteOne("whatsapp_templates", { _id: toId(id) });
  } catch (error) {
    console.error("[templates] delete failed", error);
  }
  revalidatePath("/app/whatsapp-templates");
  redirect("/app/whatsapp-templates");
}
