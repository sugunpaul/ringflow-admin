import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { FieldError } from "@/components/workspace/action-form";
import { ENQUIRY_SOURCES, ENQUIRY_STATUSES } from "@/lib/validation/enquiry";
import { titleCase } from "@/lib/utils";

export interface EnquiryDefaults {
  customer_name?: string;
  phone?: string | null;
  email?: string | null;
  source?: string;
  status?: string;
  notes?: string | null;
  follow_up_date?: string | null;
  assigned_to?: string | null;
}

/** Fields shared by the create and edit enquiry forms. */
export function EnquiryFields({
  defaults = {},
  members,
}: {
  defaults?: EnquiryDefaults;
  /** Pass to show the assignee picker (Client Admins only). */
  members?: { id: string; name: string }[];
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id="customerName" label="Customer name" className="sm:col-span-2">
        <Input id="customerName" defaultValue={defaults.customer_name} maxLength={120} required />
        <FieldError name="customerName" />
      </Field>
      <Field id="phone" label="Phone number" optional>
        <Input id="phone" type="tel" defaultValue={defaults.phone ?? ""} maxLength={40} />
        <FieldError name="phone" />
      </Field>
      <Field id="email" label="Email" optional>
        <Input id="email" type="email" defaultValue={defaults.email ?? ""} maxLength={254} />
        <FieldError name="email" />
      </Field>
      <Field id="source" label="Enquiry source">
        <Select id="source" defaultValue={defaults.source ?? "other"} options={ENQUIRY_SOURCES.map((s) => ({ value: s, label: titleCase(s) }))} />
        <FieldError name="source" />
      </Field>
      <Field id="status" label="Status">
        <Select id="status" defaultValue={defaults.status ?? "new"} options={ENQUIRY_STATUSES.map((s) => ({ value: s, label: titleCase(s) }))} />
        <FieldError name="status" />
      </Field>
      <Field id="followUpDate" label="Follow-up date" optional>
        <Input id="followUpDate" type="date" defaultValue={defaults.follow_up_date ?? ""} />
        <FieldError name="followUpDate" />
      </Field>
      {members ? (
        <Field id="assignedTo" label="Assigned staff">
          <Select id="assignedTo" defaultValue={defaults.assigned_to ?? ""} placeholder="Unassigned" options={members.map((m) => ({ value: m.id, label: m.name }))} />
        </Field>
      ) : null}
      <Field id="notes" label="Notes" optional className="sm:col-span-2">
        <Textarea id="notes" defaultValue={defaults.notes ?? ""} maxLength={4000} />
        <FieldError name="notes" />
      </Field>
    </div>
  );
}
