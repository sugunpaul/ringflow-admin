import { z } from "zod";
import { objectId } from "@/lib/validation/ids";

export const HOURS_MODES = [
  { value: "during_hours", label: "During business hours" },
  { value: "after_hours", label: "Outside business hours" },
  { value: "always", label: "At all times" },
] as const;
export const ROUTING_STRATEGIES = [
  { value: "ring_group", label: "Ring a group of team members at once" },
  { value: "single", label: "Ring one person, then the next" },
  { value: "voicemail", label: "Don't ring: play the greeting and offer WhatsApp" },
] as const;
export const ASSIGN_OPTIONS = [
  { value: "round_robin", label: "Share between staff in turn" },
  { value: "admin", label: "Client Admin" },
  { value: "unassigned", label: "Leave unassigned" },
] as const;
export const COLLECT_FIELDS = [
  { value: "name", label: "Caller's name" },
  { value: "reason", label: "Reason for calling" },
  { value: "preferred_time", label: "Best time to call back" },
  { value: "email", label: "Email address" },
] as const;

const values = <T extends readonly { value: string }[]>(o: T) => o.map((x) => x.value) as unknown as [T[number]["value"], ...T[number]["value"][]];
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM.");

/** Shape of call_workflows.config. The database only checks it's an object; this is the real contract. */
export const workflowConfigSchema = z
  .object({
    business_hours: z.object({
      mode: z.enum(values(HOURS_MODES)),
      use_business_settings: z.boolean(),
      custom_days: z.array(z.number().int().min(1).max(7)).max(7).optional(),
      custom_open: time.optional(),
      custom_close: time.optional(),
    }),
    routing: z.object({
      strategy: z.enum(values(ROUTING_STRATEGIES)),
      ring_timeout_seconds: z.number().int().min(0).max(120),
      targets: z.array(z.string().trim().min(1).max(60)).max(10),
    }),
    missed_call: z.object({
      send_whatsapp: z.boolean(),
      template_name: z.string().regex(/^[a-z0-9_]{0,64}$/, "Choose a template."),
      create_enquiry: z.boolean(),
      notify_team: z.boolean(),
    }),
    enquiry_collection: z.object({
      enabled: z.boolean(),
      ask_consent: z.boolean(),
      fields: z.array(z.enum(values(COLLECT_FIELDS))).max(4),
    }),
    follow_up: z.object({
      enabled: z.boolean(),
      delay_minutes: z.number().int().min(0).max(1440),
      assign_to: z.enum(values(ASSIGN_OPTIONS)),
      reminder_hours: z.number().int().min(1).max(168),
    }),
  })
  .superRefine((c, ctx) => {
    if (!c.business_hours.use_business_settings && c.business_hours.mode !== "always") {
      if (!c.business_hours.custom_open || !c.business_hours.custom_close) {
        ctx.addIssue({ code: "custom", path: ["business_hours", "custom_open"], message: "Set opening and closing times." });
      } else if (c.business_hours.custom_open >= c.business_hours.custom_close) {
        ctx.addIssue({ code: "custom", path: ["business_hours", "custom_close"], message: "Closing time must be after opening time." });
      }
    }
    if (c.missed_call.send_whatsapp && !c.missed_call.template_name) {
      ctx.addIssue({ code: "custom", path: ["missed_call", "template_name"], message: "Choose the WhatsApp template to send." });
    }
    if (c.routing.strategy !== "voicemail" && c.routing.ring_timeout_seconds < 5) {
      ctx.addIssue({ code: "custom", path: ["routing", "ring_timeout_seconds"], message: "Ring for at least 5 seconds." });
    }
  });

export type WorkflowConfig = z.infer<typeof workflowConfigSchema>;

export const workflowSchema = z.object({
  name: z.string().trim().min(1, "Give the workflow a name.").max(120, "Use 120 characters or fewer."),
  description: z.string().trim().max(500, "Use 500 characters or fewer."),
  isActive: z.boolean(),
  priority: z.number().int().min(1, "Use 1–1000.").max(1000, "Use 1–1000."),
  phoneNumberId: z.union([objectId(), z.literal("")]),
  config: workflowConfigSchema,
});

export const DEFAULT_WORKFLOW_CONFIG: WorkflowConfig = {
  business_hours: { mode: "during_hours", use_business_settings: true },
  routing: { strategy: "ring_group", ring_timeout_seconds: 25, targets: [] },
  missed_call: { send_whatsapp: true, template_name: "", create_enquiry: true, notify_team: true },
  enquiry_collection: { enabled: true, ask_consent: true, fields: ["name", "reason"] },
  follow_up: { enabled: true, delay_minutes: 5, assign_to: "round_robin", reminder_hours: 24 },
};

/** Reads a stored config, filling anything missing with defaults (older or hand-edited rows). */
export function normalizeConfig(raw: unknown): WorkflowConfig {
  const r = (raw ?? {}) as Partial<Record<keyof WorkflowConfig, object>>;
  const merged = {
    business_hours: { ...DEFAULT_WORKFLOW_CONFIG.business_hours, ...r.business_hours },
    routing: { ...DEFAULT_WORKFLOW_CONFIG.routing, ...r.routing },
    missed_call: { ...DEFAULT_WORKFLOW_CONFIG.missed_call, ...r.missed_call },
    enquiry_collection: { ...DEFAULT_WORKFLOW_CONFIG.enquiry_collection, ...r.enquiry_collection },
    follow_up: { ...DEFAULT_WORKFLOW_CONFIG.follow_up, ...r.follow_up },
  };
  const parsed = workflowConfigSchema.safeParse(merged);
  return parsed.success ? parsed.data : (merged as WorkflowConfig);
}

/** Builds the workflow input from the form's field names. */
export function readWorkflowForm(form: FormData) {
  const bool = (k: string) => form.get(k) === "on";
  const int = (k: string) => {
    const v = String(form.get(k) ?? "").trim();
    return v === "" ? Number.NaN : Number(v);
  };
  const str = (k: string) => String(form.get(k) ?? "");
  return {
    name: str("name"),
    description: str("description"),
    isActive: bool("isActive"),
    priority: int("priority"),
    phoneNumberId: str("phoneNumberId"),
    config: {
      business_hours: {
        mode: str("bh_mode"),
        use_business_settings: bool("bh_use_business_settings"),
        custom_days: form.getAll("bh_custom_days").map(Number),
        custom_open: str("bh_custom_open") || undefined,
        custom_close: str("bh_custom_close") || undefined,
      },
      routing: {
        strategy: str("rt_strategy"),
        ring_timeout_seconds: int("rt_ring_timeout_seconds"),
        targets: str("rt_targets")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      },
      missed_call: {
        send_whatsapp: bool("mc_send_whatsapp"),
        template_name: str("mc_template_name"),
        create_enquiry: bool("mc_create_enquiry"),
        notify_team: bool("mc_notify_team"),
      },
      enquiry_collection: {
        enabled: bool("ec_enabled"),
        ask_consent: bool("ec_ask_consent"),
        fields: form.getAll("ec_fields").map(String),
      },
      follow_up: {
        enabled: bool("fu_enabled"),
        delay_minutes: int("fu_delay_minutes"),
        assign_to: str("fu_assign_to"),
        reminder_hours: int("fu_reminder_hours"),
      },
    },
  };
}

/** Maps zod paths (config.routing.targets) to form field names (rt_targets). */
export const WORKFLOW_FIELD_NAMES: Record<string, string> = {
  "config.business_hours.custom_open": "bh_custom_open",
  "config.business_hours.custom_close": "bh_custom_close",
  "config.routing.ring_timeout_seconds": "rt_ring_timeout_seconds",
  "config.routing.targets": "rt_targets",
  "config.missed_call.template_name": "mc_template_name",
  "config.follow_up.delay_minutes": "fu_delay_minutes",
  "config.follow_up.reminder_hours": "fu_reminder_hours",
};
