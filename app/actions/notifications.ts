"use server";

import { revalidatePath } from "next/cache";
import { authorizeAction } from "@/lib/auth/action";

/** Marks the signed-in user's notifications in the open organization as read (own only, tenant layer). */
export async function markAllNotificationsRead(): Promise<void> {
  const auth = await authorizeAction();
  if (!auth.ok) return;
  try {
    await auth.tdb.updateMany("notifications", { readAt: null }, { readAt: new Date() });
  } catch (error) {
    console.error("[notifications] mark read failed", error);
  }
  revalidatePath("/app", "layout");
}
