"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionFailure, authorizeAction, zodFailure } from "@/lib/auth/action";
import { toId } from "@/lib/db/ids";
import type { FormState } from "@/lib/form-state";
import { objectId } from "@/lib/validation/ids";

const numberSchema = z.object({
  phoneNumberId: objectId(),
  label: z.string().trim().min(1, "Enter a label.").max(80, "Use 80 characters or fewer."),
  isPrimary: z.boolean(),
});

/** Phone number label and primary flag. Status and provider links are server-managed. */
export async function updatePhoneNumber(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorizeAction("manage_integrations");
  if (!auth.ok) return auth.state;
  const parsed = numberSchema.safeParse({
    phoneNumberId: form.get("phoneNumberId"),
    label: form.get("label") ?? "",
    isPrimary: form.get("isPrimary") === "on",
  });
  if (!parsed.success) return zodFailure(parsed.error);
  const id = toId(parsed.data.phoneNumberId);

  try {
    if (parsed.data.isPrimary) await auth.tdb.updateMany("phone_numbers", { _id: { $ne: id } }, { isPrimary: false });
    const doc = await auth.tdb.updateOne("phone_numbers", { _id: id }, { label: parsed.data.label, isPrimary: parsed.data.isPrimary });
    if (!doc) return { status: "error", message: "This number wasn't found." };
  } catch (error) {
    return actionFailure(error, "update phone number");
  }
  revalidatePath("/app/integrations");
  return { status: "success", message: "Number saved." };
}

const providerSchema = z.object({
  kind: z.enum(["call", "whatsapp"]),
  accountId: objectId(),
  displayName: z.string().trim().min(1, "Enter a name.").max(120, "Use 120 characters or fewer."),
});

/** Renames a provider account. Credentials and connection status can't be set from the browser. */
export async function renameProvider(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorizeAction("manage_integrations");
  if (!auth.ok) return auth.state;
  const parsed = providerSchema.safeParse({ kind: form.get("kind"), accountId: form.get("accountId"), displayName: form.get("displayName") ?? "" });
  if (!parsed.success) return zodFailure(parsed.error);
  const entity = parsed.data.kind === "call" ? "call_provider_accounts" : "whatsapp_provider_accounts";
  try {
    const doc = await auth.tdb.updateOne(entity, { _id: toId(parsed.data.accountId) }, { displayName: parsed.data.displayName });
    if (!doc) return { status: "error", message: "This integration wasn't found." };
  } catch (error) {
    return actionFailure(error, "rename provider");
  }
  revalidatePath("/app/integrations");
  return { status: "success", message: "Saved." };
}
