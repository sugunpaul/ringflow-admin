import { z } from "zod";

export const TEMPLATE_CATEGORIES = [
  { value: "utility", label: "Utility", description: "Follow-ups, confirmations and updates about a customer's enquiry." },
  { value: "marketing", label: "Marketing", description: "Offers and promotions. Needs separate marketing consent." },
  { value: "authentication", label: "Authentication", description: "One-time codes." },
] as const;

/** Statuses a business can set. "approved" and "rejected" come from the WhatsApp provider. */
export const EDITABLE_TEMPLATE_STATUSES = [
  { value: "draft", label: "Draft" },
  { value: "submitted", label: "Ready to submit" },
  { value: "paused", label: "Paused" },
] as const;

export const TEMPLATE_LANGUAGES = [
  { value: "en_GB", label: "English (UK)" },
  { value: "en_US", label: "English (US)" },
  { value: "hi", label: "Hindi" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "ar", label: "Arabic" },
] as const;

/** Placeholder numbers used in the body, e.g. "Hi {{1}}" → [1]. */
export function placeholders(body: string): number[] {
  return [...new Set([...body.matchAll(/\{\{(\d{1,2})\}\}/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
}

export const templateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9_]{1,64}$/, "Use lowercase letters, numbers and underscores only, e.g. booking_reminder."),
    category: z.enum(TEMPLATE_CATEGORIES.map((c) => c.value) as ["utility", "marketing", "authentication"]),
    language: z.enum(TEMPLATE_LANGUAGES.map((l) => l.value) as [string, ...string[]]),
    header: z.string().trim().max(60, "Use 60 characters or fewer.").transform((v) => v || null),
    body: z.string().trim().min(1, "Write the message.").max(1024, "Use 1,024 characters or fewer."),
    footer: z.string().trim().max(60, "Use 60 characters or fewer.").transform((v) => v || null),
    variables: z.array(z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, "Variable names use lowercase letters, numbers and underscores.")).max(10),
    status: z.enum(EDITABLE_TEMPLATE_STATUSES.map((s) => s.value) as ["draft", "submitted", "paused"]),
  })
  .superRefine((t, ctx) => {
    const used = placeholders(t.body);
    const expected = used.map((_, i) => i + 1);
    if (used.join() !== expected.join()) {
      ctx.addIssue({ code: "custom", path: ["body"], message: "Number placeholders in order: {{1}}, {{2}}, {{3}}…" });
    } else if (used.length !== t.variables.length) {
      ctx.addIssue({
        code: "custom",
        path: ["variables"],
        message: `The message uses ${used.length} placeholder${used.length === 1 ? "" : "s"}; name ${used.length === 1 ? "it" : "each one"} here, in order.`,
      });
    }
  });

export function readTemplateForm(form: FormData) {
  return {
    name: String(form.get("name") ?? ""),
    category: String(form.get("category") ?? ""),
    language: String(form.get("language") ?? ""),
    header: String(form.get("header") ?? ""),
    body: String(form.get("body") ?? ""),
    footer: String(form.get("footer") ?? ""),
    variables: String(form.get("variables") ?? "")
      .split(",")
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean),
    status: String(form.get("status") ?? "draft"),
  };
}
