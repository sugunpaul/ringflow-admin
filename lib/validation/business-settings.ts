import { z } from "zod";

export const NOTIFICATION_PREFERENCES = [
  { key: "new_enquiry_email", label: "Email me about new enquiries" },
  { key: "missed_call_email", label: "Email me about missed calls" },
  { key: "failed_message_alert", label: "Alert me when a WhatsApp message fails" },
  { key: "daily_summary_email", label: "Send a daily summary email" },
] as const;

export const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "ar", label: "Arabic" },
] as const;

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer.`)
    .transform((v) => v || null);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:00)?$/, "Use HH:MM.");

function isTimezone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const businessSettingsSchema = z
  .object({
    businessName: z.string().trim().min(1, "Enter your business name.").max(200, "Use 200 characters or fewer."),
    businessEmail: text(254).refine((v) => v === null || z.email().safeParse(v).success, "Enter a valid email address."),
    businessPhone: text(40).refine((v) => v === null || /^[+\d][\d\s()-]{5,38}$/.test(v), "Enter a valid phone number."),
    addressLine1: text(200),
    addressLine2: text(200),
    city: text(100),
    region: text(100),
    postalCode: text(20),
    country: text(100),
    website: text(300).refine((v) => v === null || /^https?:\/\/[^\s]+\.[^\s]+$/i.test(v), "Enter a full address starting with https://"),
    timezone: z.string().refine(isTimezone, "Choose a timezone."),
    workingDays: z.array(z.number().int().min(1).max(7)).min(1, "Choose at least one working day."),
    openingTime: time,
    closingTime: time,
    defaultLanguage: z.enum(LANGUAGES.map((l) => l.value) as [string, ...string[]], "Choose a language."),
    notifications: z.record(z.string(), z.boolean()),
  })
  .refine((v) => v.openingTime < v.closingTime, { message: "Closing time must be after opening time.", path: ["closingTime"] });

export function readBusinessSettings(form: FormData) {
  const s = (k: string) => String(form.get(k) ?? "");
  return {
    businessName: s("businessName"),
    businessEmail: s("businessEmail"),
    businessPhone: s("businessPhone"),
    addressLine1: s("addressLine1"),
    addressLine2: s("addressLine2"),
    city: s("city"),
    region: s("region"),
    postalCode: s("postalCode"),
    country: s("country"),
    website: s("website"),
    timezone: s("timezone"),
    workingDays: form.getAll("workingDays").map(Number),
    openingTime: s("openingTime"),
    closingTime: s("closingTime"),
    defaultLanguage: s("defaultLanguage"),
    notifications: Object.fromEntries(NOTIFICATION_PREFERENCES.map((p) => [p.key, form.get(`notify_${p.key}`) === "on"])),
  };
}
