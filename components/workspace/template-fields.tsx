import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { FieldError } from "@/components/workspace/action-form";
import { EDITABLE_TEMPLATE_STATUSES, TEMPLATE_CATEGORIES, TEMPLATE_LANGUAGES } from "@/lib/validation/template";

export interface TemplateValues {
  name: string;
  category: string;
  language: string;
  header: string | null;
  body: string;
  footer: string | null;
  variables: string[];
  status: string;
}

export function TemplateFields({ values, submitLabel }: { values: TemplateValues; submitLabel: string }) {
  const providerOwned = values.status === "approved" || values.status === "rejected";
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="name" label="Template name" hint="Lowercase with underscores, e.g. booking_reminder." className="sm:col-span-2">
          <Input id="name" defaultValue={values.name} maxLength={64} required pattern="[a-z0-9_]+" />
          <FieldError name="name" />
        </Field>
        <Field id="category" label="Category" hint={TEMPLATE_CATEGORIES.map((c) => `${c.label}: ${c.description}`).join(" ")}>
          <Select id="category" defaultValue={values.category} options={TEMPLATE_CATEGORIES} />
        </Field>
        <Field id="language" label="Language">
          <Select id="language" defaultValue={values.language} options={TEMPLATE_LANGUAGES} />
        </Field>
      </div>
      <Field id="header" label="Header" optional>
        <Input id="header" defaultValue={values.header ?? ""} maxLength={60} />
        <FieldError name="header" />
      </Field>
      <Field id="body" label="Message" hint="Use {{1}}, {{2}}… where personal details go.">
        <Textarea id="body" defaultValue={values.body} maxLength={1024} className="min-h-32" required />
        <FieldError name="body" />
      </Field>
      <Field id="variables" label="Variables" hint="Name each placeholder in order, separated by commas, e.g. customer_name, booking_date.">
        <Input id="variables" defaultValue={values.variables.join(", ")} maxLength={400} />
        <FieldError name="variables" />
      </Field>
      <Field id="footer" label="Footer" optional>
        <Input id="footer" defaultValue={values.footer ?? ""} maxLength={60} />
        <FieldError name="footer" />
      </Field>
      <Field
        id="status"
        label="Status"
        hint={providerOwned ? `Currently ${values.status} by the WhatsApp provider. Choose Paused to stop using it.` : "Approval is given by the WhatsApp provider once it's connected."}
      >
        <Select
          id="status"
          defaultValue={providerOwned ? "draft" : values.status}
          options={providerOwned ? [{ value: "draft", label: `Keep: ${values.status}` }, { value: "paused", label: "Paused" }] : EDITABLE_TEMPLATE_STATUSES}
        />
      </Field>
      <SubmitButton>{submitLabel}</SubmitButton>
    </div>
  );
}
