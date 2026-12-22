import type { Metadata } from "next";
import { Suspense } from "react";
import { updateGreetingSettings } from "@/app/actions/settings";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import { AccessDenied, EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { SubmitButton } from "@/components/ui/submit-button";
import { ActionForm, FieldError } from "@/components/workspace/action-form";
import { GreetingPreview } from "@/components/workspace/greeting-preview";
import { SampleDataBanner } from "@/components/workspace/sample-data-banner";
import { hasPermission, requireWorkspace } from "@/lib/auth/workspace";
import { getGreetingSettings } from "@/lib/data/settings";
import { GREETING_LANGUAGES, VOICE_GENDERS, VOICE_STYLES, type GreetingValues } from "@/lib/validation/greeting";

export const metadata: Metadata = { title: "Greeting Settings" };

export default function Page() {
  return (
    <Suspense fallback={<PageLoading label="Loading greetings…" />}>
      <Greetings />
    </Suspense>
  );
}

const MESSAGES: { key: keyof GreetingValues; label: string; hint: string }[] = [
  { key: "business_greeting", label: "Business greeting", hint: "The first thing every caller hears." },
  { key: "welcome_message", label: "Welcome message", hint: "Follows the greeting. A good place to ask for WhatsApp consent." },
  { key: "business_hours_greeting", label: "Business hours greeting", hint: "Played while you're open." },
  { key: "after_hours_greeting", label: "After-hours greeting", hint: "Played outside your working hours." },
  { key: "holiday_greeting", label: "Holiday greeting", hint: "Played while a holiday workflow is active." },
  { key: "fallback_message", label: "Fallback message", hint: "Played if the call can't be connected." },
];

async function Greetings() {
  const ws = await requireWorkspace();
  if (!hasPermission(ws, "manage_workflows")) return <AccessDenied permission="Manage workflows" />;
  let data: GreetingValues | null;
  try {
    data = await getGreetingSettings(ws);
  } catch (error) {
    console.error("[greeting]", error instanceof Error ? error.message : error);
    return <ErrorState />;
  }
  return (
    <>
      <PageHeader title="Greeting Settings" description="What callers hear when they ring your business." />
      {ws.org.isSample ? <SampleDataBanner /> : null}
      {!data ? (
        <Card>
          <EmptyState title="Greetings aren't set up yet" description="Contact RingFlow support to set up your greeting." />
        </Card>
      ) : (
        <ActionForm action={updateGreetingSettings} className="grid gap-6 lg:grid-cols-[1fr_22rem]">
          <div className="space-y-6">
            <Card>
              <CardHeader title="Messages" />
              <CardBody className="space-y-5">
                {MESSAGES.map((m) => (
                  <Field key={m.key} id={m.key} label={m.label} hint={m.hint}>
                    <Textarea id={m.key} defaultValue={String(data[m.key] ?? "")} maxLength={500} className="min-h-20" />
                    <FieldError name={m.key} />
                  </Field>
                ))}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Voice" />
              <CardBody className="grid gap-4 sm:grid-cols-2">
                <Field id="language" label="Language">
                  <Select id="language" defaultValue={data.language} options={GREETING_LANGUAGES} />
                  <FieldError name="language" />
                </Field>
                <Field id="voice_gender" label="Voice">
                  <Select id="voice_gender" defaultValue={data.voice_gender} options={VOICE_GENDERS} />
                </Field>
                <Field id="voice_style" label="Speaking style">
                  <Select id="voice_style" defaultValue={data.voice_style} options={VOICE_STYLES} />
                </Field>
                <Field id="speaking_rate" label="Speaking speed" hint="1 is normal speed.">
                  <Input id="speaking_rate" type="number" step={0.05} min={0.5} max={1.5} defaultValue={String(data.speaking_rate)} />
                  <FieldError name="speaking_rate" />
                </Field>
                <Field
                  id="name_pronunciation"
                  label="How to pronounce your business name"
                  hint={`Spell it how it sounds, e.g. "${ws.org.name.toUpperCase().replace(/ /g, "-")}".`}
                  className="sm:col-span-2"
                >
                  <Input id="name_pronunciation" defaultValue={data.name_pronunciation} maxLength={200} />
                  <FieldError name="name_pronunciation" />
                </Field>
              </CardBody>
            </Card>
            <SubmitButton size="lg">Save greeting settings</SubmitButton>
          </div>
          <div>
            <Card className="lg:sticky lg:top-20">
              <CardHeader title="Preview" description="Hear it before you save." />
              <CardBody>
                <GreetingPreview businessName={ws.org.name} />
              </CardBody>
            </Card>
          </div>
        </ActionForm>
      )}
    </>
  );
}
