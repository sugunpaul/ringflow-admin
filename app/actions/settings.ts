"use server";

import { revalidatePath } from "next/cache";
import { actionFailure, authorizeAction, zodFailure } from "@/lib/auth/action";
import { camelKeys } from "@/lib/data/settings";
import type { FormState } from "@/lib/form-state";
import { businessSettingsSchema, readBusinessSettings } from "@/lib/validation/business-settings";
import { GREETING_FIELDS, greetingSchema } from "@/lib/validation/greeting";

export async function updateGreetingSettings(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorizeAction("manage_workflows");
  if (!auth.ok) return auth.state;
  const parsed = greetingSchema.safeParse(Object.fromEntries(GREETING_FIELDS.map((k) => [k, form.get(k) ?? ""])));
  if (!parsed.success) return zodFailure(parsed.error);

  try {
    const doc = await auth.tdb.updateOne("greeting_settings", {}, camelKeys(parsed.data));
    if (!doc) return { status: "error", message: "Greeting settings aren't set up for this organization yet. Contact support." };
  } catch (error) {
    return actionFailure(error, "update greeting");
  }
  revalidatePath("/app/greeting-settings");
  return { status: "success", message: "Greeting settings saved." };
}

/** Business settings are Client Admin only (checked here and in the tenant layer). */
export async function updateBusinessSettings(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorizeAction({ adminOnly: true });
  if (!auth.ok) return auth.state;
  const parsed = businessSettingsSchema.safeParse(readBusinessSettings(form));
  if (!parsed.success) return zodFailure(parsed.error);
  const { businessName, notifications, openingTime, closingTime, ...s } = parsed.data;

  try {
    await auth.tdb.renameOrganization(businessName);
    const doc = await auth.tdb.updateOne("organization_settings", {}, {
      ...s,
      openingTime: openingTime.slice(0, 5),
      closingTime: closingTime.slice(0, 5),
      notificationPreferences: notifications,
    });
    if (!doc) return { status: "error", message: "Settings weren't found for this organization." };
  } catch (error) {
    return actionFailure(error, "update settings");
  }
  revalidatePath("/app", "layout");
  return { status: "success", message: "Business settings saved." };
}
