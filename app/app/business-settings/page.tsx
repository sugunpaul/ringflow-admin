import type { Metadata } from "next";
import { Suspense } from "react";
import { updateBusinessSettings } from "@/app/actions/settings";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox, Field, Input, Select } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import { AccessDenied, ErrorState, PageLoading } from "@/components/ui/states";
import { SubmitButton } from "@/components/ui/submit-button";
import { ActionForm, FieldError } from "@/components/workspace/action-form";
import { SampleDataBanner } from "@/components/workspace/sample-data-banner";
import { isAdmin, requireWorkspace } from "@/lib/auth/workspace";
import { getBusinessSettings } from "@/lib/data/settings";
import { LANGUAGES, NOTIFICATION_PREFERENCES } from "@/lib/validation/business-settings";

export const metadata: Metadata = { title: "Business Settings" };

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export default function Page() {
  return (
    <Suspense fallback={<PageLoading label="Loading settings…" />}>
      <BusinessSettings />
    </Suspense>
  );
}

async function BusinessSettings() {
  const ws = await requireWorkspace();
  if (!isAdmin(ws)) return <AccessDenied />;
  let s: Awaited<ReturnType<typeof getBusinessSettings>>;
  try {
    s = await getBusinessSettings(ws);
  } catch (error) {
    console.error("[settings]", error instanceof Error ? error.message : error);
    return <ErrorState />;
  }
  if (!s) return <ErrorState description="Business settings aren't set up for this organization yet. Contact support." />;
  const timezones = Intl.supportedValuesOf("timeZone");
  const text = (id: string, label: string, value: string | null, props: Record<string, unknown> = {}) => (
    <Field id={id} label={label} optional>
      <Input id={id} defaultValue={value ?? ""} {...props} />
      <FieldError name={id} />
    </Field>
  );

  return (
    <>
      <PageHeader title="Business Settings" description="Your business details, opening hours and notification preferences." />
      {ws.org.isSample ? <SampleDataBanner /> : null}
      <ActionForm action={updateBusinessSettings} className="max-w-4xl space-y-6">
        <Card>
          <CardHeader title="Business details" />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field id="businessName" label="Business name" className="sm:col-span-2">
              <Input id="businessName" defaultValue={ws.org.name} maxLength={200} required />
              <FieldError name="businessName" />
            </Field>
            {text("businessEmail", "Business email", s.business_email, { type: "email", maxLength: 254 })}
            {text("businessPhone", "Business phone", s.business_phone, { type: "tel", maxLength: 40 })}
            {text("website", "Website", s.website, { type: "url", placeholder: "https://", maxLength: 300 })}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Address" />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            {text("addressLine1", "Address line 1", s.address_line1, { maxLength: 200 })}
            {text("addressLine2", "Address line 2", s.address_line2, { maxLength: 200 })}
            {text("city", "Town or city", s.city, { maxLength: 100 })}
            {text("region", "County / state", s.region, { maxLength: 100 })}
            {text("postalCode", "Postcode", s.postal_code, { maxLength: 20 })}
            {text("country", "Country", s.country, { maxLength: 100 })}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Working hours" description="Used by call workflows to decide between business-hours and after-hours greetings." />
          <CardBody className="grid gap-4 sm:grid-cols-3">
            <Field id="timezone" label="Timezone">
              <Select id="timezone" defaultValue={s.timezone} options={timezones.map((t) => ({ value: t, label: t.replace(/_/g, " ") }))} />
              <FieldError name="timezone" />
            </Field>
            <Field id="openingTime" label="Opening time">
              <Input id="openingTime" type="time" defaultValue={s.opening_time.slice(0, 5)} />
              <FieldError name="openingTime" />
            </Field>
            <Field id="closingTime" label="Closing time">
              <Input id="closingTime" type="time" defaultValue={s.closing_time.slice(0, 5)} />
              <FieldError name="closingTime" />
            </Field>
            <div className="sm:col-span-3">
              <p className="mb-1.5 text-sm font-medium">Working days</p>
              <div className="flex flex-wrap gap-1">
                {DAYS.map((d, i) => (
                  <Checkbox
                    key={d}
                    id={`day-${i + 1}`}
                    name="workingDays"
                    value={String(i + 1)}
                    defaultChecked={s.working_days.includes(i + 1)}
                    label={d}
                    className="border border-line"
                  />
                ))}
              </div>
              <FieldError name="workingDays" />
            </div>
            <Field id="defaultLanguage" label="Default language">
              <Select id="defaultLanguage" defaultValue={s.default_language} options={LANGUAGES} />
              <FieldError name="defaultLanguage" />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Notifications" />
          <CardBody className="grid gap-1 sm:grid-cols-2">
            {NOTIFICATION_PREFERENCES.map((p) => (
              <Checkbox key={p.key} id={`notify_${p.key}`} name={`notify_${p.key}`} defaultChecked={Boolean(s.notification_preferences?.[p.key])} label={p.label} />
            ))}
          </CardBody>
        </Card>

        <SubmitButton size="lg">Save business settings</SubmitButton>
      </ActionForm>
    </>
  );
}
