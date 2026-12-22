import type { ReactNode } from "react";
import { Clock, MessageCircle, PhoneForwarded, PhoneMissed, ClipboardList } from "lucide-react";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { FieldError } from "@/components/workspace/action-form";
import {
  ASSIGN_OPTIONS,
  COLLECT_FIELDS,
  HOURS_MODES,
  ROUTING_STRATEGIES,
  type WorkflowConfig,
} from "@/lib/validation/workflow";
import { formatPhone } from "@/lib/utils";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function Section({ icon: Icon, title, description, children }: { icon: typeof Clock; title: string; description: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-xl border border-line p-5">
      <legend className="sr-only">{title}</legend>
      <div className="mb-4 flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-800">
          <Icon aria-hidden className="size-4.5" />
        </span>
        <div>
          <p className="font-semibold">{title}</p>
          <p className="text-sm text-navy/60">{description}</p>
        </div>
      </div>
      {children}
    </fieldset>
  );
}

export interface WorkflowFormValues {
  name: string;
  description: string;
  is_active: boolean;
  priority: number;
  phone_number_id: string | null;
  config: WorkflowConfig;
}

/** All workflow fields. Rendered inside an <ActionForm> bound to create/updateWorkflow. */
export function WorkflowFields({
  values,
  numbers,
  templates,
  submitLabel,
}: {
  values: WorkflowFormValues;
  numbers: { id: string; label: string; e164: string }[];
  templates: { name: string; status: string }[];
  submitLabel: string;
}) {
  const c = values.config;
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="name" label="Workflow name" className="sm:col-span-2">
          <Input id="name" defaultValue={values.name} maxLength={120} required />
          <FieldError name="name" />
        </Field>
        <Field id="description" label="What it does" optional className="sm:col-span-2">
          <Textarea id="description" defaultValue={values.description} maxLength={500} className="min-h-16" />
          <FieldError name="description" />
        </Field>
        <Field id="phoneNumberId" label="Business number" hint="Which number this workflow answers.">
          <Select
            id="phoneNumberId"
            defaultValue={values.phone_number_id ?? ""}
            placeholder="All business numbers"
            options={numbers.map((n) => ({ value: n.id, label: `${n.label} (${formatPhone(n.e164)})` }))}
          />
        </Field>
        <Field id="priority" label="Priority" hint="Lower numbers are checked first when workflows overlap.">
          <Input id="priority" type="number" min={1} max={1000} defaultValue={values.priority} />
          <FieldError name="priority" />
        </Field>
        <div className="sm:col-span-2">
          <Checkbox id="isActive" name="isActive" defaultChecked={values.is_active} label="Active" description="Inactive workflows are kept but never run." />
        </div>
      </div>

      <Section icon={Clock} title="Business hours" description="When this workflow should handle calls.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="bh_mode" label="Runs">
            <Select id="bh_mode" defaultValue={c.business_hours.mode} options={HOURS_MODES} />
          </Field>
          <div className="self-end">
            <Checkbox
              id="bh_use_business_settings"
              name="bh_use_business_settings"
              defaultChecked={c.business_hours.use_business_settings}
              label="Use the hours in Business Settings"
              description="Untick to set custom hours for this workflow."
            />
          </div>
          <Field id="bh_custom_open" label="Custom opening time" optional>
            <Input id="bh_custom_open" type="time" defaultValue={c.business_hours.custom_open ?? ""} />
            <FieldError name="bh_custom_open" />
          </Field>
          <Field id="bh_custom_close" label="Custom closing time" optional>
            <Input id="bh_custom_close" type="time" defaultValue={c.business_hours.custom_close ?? ""} />
            <FieldError name="bh_custom_close" />
          </Field>
          <div className="sm:col-span-2">
            <p className="mb-1.5 text-sm font-medium">Custom days</p>
            <div className="flex flex-wrap gap-1">
              {DAYS.map((d, i) => (
                <Checkbox
                  key={d}
                  id={`bh_day_${i + 1}`}
                  name="bh_custom_days"
                  value={String(i + 1)}
                  defaultChecked={(c.business_hours.custom_days ?? [1, 2, 3, 4, 5]).includes(i + 1)}
                  label={d}
                  className="border border-line"
                />
              ))}
            </div>
          </div>
        </div>
      </Section>

      <Section icon={PhoneForwarded} title="Call routing" description="Who the call rings, and for how long.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="rt_strategy" label="Routing" className="sm:col-span-2">
            <Select id="rt_strategy" defaultValue={c.routing.strategy} options={ROUTING_STRATEGIES} />
          </Field>
          <Field id="rt_ring_timeout_seconds" label="Ring for (seconds)">
            <Input id="rt_ring_timeout_seconds" type="number" min={0} max={120} defaultValue={c.routing.ring_timeout_seconds} />
            <FieldError name="rt_ring_timeout_seconds" />
          </Field>
          <Field id="rt_targets" label="Ring these teams or desks" optional hint="Separate with commas, e.g. Front desk, Reservations.">
            <Input id="rt_targets" defaultValue={c.routing.targets.join(", ")} maxLength={600} />
            <FieldError name="rt_targets" />
          </Field>
        </div>
      </Section>

      <Section icon={PhoneMissed} title="Missed-call handling" description="What happens when nobody answers.">
        <div className="grid gap-2 sm:grid-cols-2">
          <Checkbox id="mc_send_whatsapp" name="mc_send_whatsapp" defaultChecked={c.missed_call.send_whatsapp} label="Send a WhatsApp follow-up" description="Only to callers who gave consent." />
          <Field id="mc_template_name" label="Template to send">
            <Select
              id="mc_template_name"
              defaultValue={c.missed_call.template_name}
              placeholder="Choose a template"
              options={templates.map((t) => ({ value: t.name, label: `${t.name}${t.status === "approved" ? "" : ` (${t.status})`}` }))}
            />
            <FieldError name="mc_template_name" />
          </Field>
          <Checkbox id="mc_create_enquiry" name="mc_create_enquiry" defaultChecked={c.missed_call.create_enquiry} label="Create an enquiry" />
          <Checkbox id="mc_notify_team" name="mc_notify_team" defaultChecked={c.missed_call.notify_team} label="Notify the team" />
        </div>
      </Section>

      <Section icon={ClipboardList} title="Enquiry collection" description="What the greeting asks the caller.">
        <div className="grid gap-2 sm:grid-cols-2">
          <Checkbox id="ec_enabled" name="ec_enabled" defaultChecked={c.enquiry_collection.enabled} label="Collect enquiry details" />
          <Checkbox id="ec_ask_consent" name="ec_ask_consent" defaultChecked={c.enquiry_collection.ask_consent} label="Ask for WhatsApp consent" description="Recommended: messages are only sent with consent." />
          <div className="sm:col-span-2">
            <p className="mt-2 mb-1.5 text-sm font-medium">Ask for</p>
            <div className="flex flex-wrap gap-1">
              {COLLECT_FIELDS.map((f) => (
                <Checkbox
                  key={f.value}
                  id={`ec_field_${f.value}`}
                  name="ec_fields"
                  value={f.value}
                  defaultChecked={c.enquiry_collection.fields.includes(f.value)}
                  label={f.label}
                  className="border border-line"
                />
              ))}
            </div>
          </div>
        </div>
      </Section>

      <Section icon={MessageCircle} title="Follow-up actions" description="Who follows up, and when.">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <Checkbox id="fu_enabled" name="fu_enabled" defaultChecked={c.follow_up.enabled} label="Create a follow-up task" />
          </div>
          <Field id="fu_assign_to" label="Assign to">
            <Select id="fu_assign_to" defaultValue={c.follow_up.assign_to} options={ASSIGN_OPTIONS} />
          </Field>
          <Field id="fu_delay_minutes" label="Send after (minutes)">
            <Input id="fu_delay_minutes" type="number" min={0} max={1440} defaultValue={c.follow_up.delay_minutes} />
            <FieldError name="fu_delay_minutes" />
          </Field>
          <Field id="fu_reminder_hours" label="Remind after (hours)">
            <Input id="fu_reminder_hours" type="number" min={1} max={168} defaultValue={c.follow_up.reminder_hours} />
            <FieldError name="fu_reminder_hours" />
          </Field>
        </div>
      </Section>

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>{submitLabel}</SubmitButton>
        <p className="text-xs text-navy/55">Saved workflows don&apos;t run until a call provider is connected.</p>
      </div>
    </div>
  );
}
