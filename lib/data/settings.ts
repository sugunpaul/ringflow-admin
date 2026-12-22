import "server-only";

import { tenantDb, type Workspace } from "@/lib/auth/workspace";
import { toRow } from "@/lib/db/ids";
import type { GreetingValues } from "@/lib/validation/greeting";

export interface SettingsRow {
  business_email: string | null;
  business_phone: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  region: string | null;
  postal_code: string | null;
  country: string | null;
  website: string | null;
  timezone: string;
  working_days: number[];
  opening_time: string;
  closing_time: string;
  default_language: string;
  notification_preferences: Record<string, boolean>;
}

/** Business settings (any member can read; only admins can save). */
export async function getBusinessSettings(ws: Workspace): Promise<SettingsRow | null> {
  const t = await tenantDb(ws);
  const doc = await t.findOne("organization_settings");
  if (!doc) return null;
  // notificationPreferences keys are already snake_case; toRow leaves them as they are.
  return toRow<SettingsRow>(doc);
}

/** Greeting settings (manage_workflows, enforced by the tenant layer). */
export async function getGreetingSettings(ws: Workspace): Promise<GreetingValues | null> {
  const t = await tenantDb(ws);
  const doc = await t.findOne("greeting_settings");
  return doc ? toRow<GreetingValues>(doc) : null;
}

/** snake_case form values → camelCase document fields. */
export function camelKeys<T extends Record<string, unknown>>(values: T): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase()), v]));
}
