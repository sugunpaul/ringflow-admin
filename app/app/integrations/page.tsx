import type { Metadata } from "next";
import { Suspense } from "react";
import { KeyRound, MessageCircle, Phone, PhoneCall } from "lucide-react";
import { renameProvider, updatePhoneNumber } from "@/app/actions/integrations";
import { Badge, SampleBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, DetailList } from "@/components/ui/card";
import { Checkbox, Input } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import { AccessDenied, EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { SubmitButton } from "@/components/ui/submit-button";
import { ActionForm, FieldError } from "@/components/workspace/action-form";
import { SampleDataBanner } from "@/components/workspace/sample-data-banner";
import { hasPermission, requireWorkspace } from "@/lib/auth/workspace";
import { getOrgTimezone } from "@/lib/data/common";
import { formatDateTime, formatRelative } from "@/lib/dates";
import { getIntegrations, type ProviderRow } from "@/lib/data/integrations";
import { formatPhone } from "@/lib/utils";

export const metadata: Metadata = { title: "Integrations" };

/** A demo account is never displayed as live, whatever the row says. */
const displayStatus = (p: { status: string; is_demo: boolean }) => (p.is_demo && p.status === "live" ? "demo_only" : p.status);

export default function Page() {
  return (
    <Suspense fallback={<PageLoading label="Loading integrations…" />}>
      <Integrations />
    </Suspense>
  );
}

async function Integrations() {
  const ws = await requireWorkspace();
  if (!hasPermission(ws, "manage_integrations")) return <AccessDenied permission="Manage integrations" />;
  let data: Awaited<ReturnType<typeof getIntegrations>>;
  let tz: string;
  try {
    [data, tz] = await Promise.all([getIntegrations(ws), getOrgTimezone(ws)]);
  } catch (error) {
    console.error("[integrations]", error instanceof Error ? error.message : error);
    return <ErrorState />;
  }
  const { call, whatsapp: wa, numbers } = data;
  const providerCard = (kind: "call" | "whatsapp", title: string, Icon: typeof Phone, rows: ProviderRow[]) => (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Icon aria-hidden className="size-4 text-teal-700" /> {title}
          </span>
        }
        description={kind === "call" ? "Answers and routes your business calls." : "Sends follow-up messages to callers who gave consent."}
      />
      {rows.length === 0 ? (
        <EmptyState icon={Icon} title="Not set up" description="No provider account has been added yet." />
      ) : (
        rows.map((p) => (
          <CardBody key={p.id} className="space-y-4 border-b border-line last:border-b-0">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge kind="integration" status={displayStatus(p)} />
              <StatusBadge kind="health" status={p.health} />
              {p.is_demo ? <Badge tone="warning">Demo account</Badge> : null}
            </div>
            <DetailList
              items={[
                { label: "Provider", value: p.provider },
                { label: "Connection status", value: <StatusBadge kind="integration" status={displayStatus(p)} /> },
                { label: "Configuration", value: p.config_complete ? "Complete" : "Incomplete: credentials not added" },
                { label: "Integration health", value: `${p.health === "unknown" ? "Not checked" : p.health}${p.last_checked_at ? ` · checked ${formatRelative(p.last_checked_at)}` : ""}` },
                ...(kind === "whatsapp" ? [{ label: "Sender number", value: formatPhone(p.sender_number) }] : []),
                { label: "Last updated", value: formatDateTime(p.updated_at, tz) },
                { label: "Credentials", value: <span className="inline-flex items-center gap-1.5 text-navy/60"><KeyRound aria-hidden className="size-3.5" /> Stored securely, never shown here</span> },
              ]}
            />
            <ActionForm action={renameProvider} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="kind" value={kind} />
              <input type="hidden" name="accountId" value={p.id} />
              <div className="min-w-56 flex-1">
                <label htmlFor={`name-${p.id}`} className="mb-1 block text-xs font-medium text-navy/60">Display name</label>
                <Input id={`name-${p.id}`} name="displayName" defaultValue={p.display_name} maxLength={120} />
                <FieldError name="displayName" />
              </div>
              <SubmitButton variant="secondary">Save</SubmitButton>
              <Button type="button" disabled title="Live provider connections open in a later phase">
                Connect provider
              </Button>
            </ActionForm>
          </CardBody>
        ))
      )}
    </Card>
  );

  return (
    <>
      <PageHeader title="Integrations" description="Your call provider, WhatsApp provider and business numbers." />
      {ws.org.isSample ? <SampleDataBanner /> : null}
      <div className="mb-6 rounded-xl border border-line bg-white p-4 text-sm text-navy/70">
        <strong className="text-navy">No live connections in this phase.</strong> Integrations show as{" "}
        <StatusBadge kind="integration" status="not_connected" /> or <StatusBadge kind="integration" status="demo_only" /> until RingFlow
        connects a provider with you.
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        {providerCard("call", "Call provider", PhoneCall, call)}
        {providerCard("whatsapp", "WhatsApp provider", MessageCircle, wa)}
      </div>

      <Card className="mt-6">
        <CardHeader title="Phone number configuration" description="The numbers customers call. RingFlow sets these up with your call provider." />
        {numbers.length ? (
          <ul className="divide-y divide-line">
            {numbers.map((n) => (
              <li key={n.id} className="grid gap-4 px-5 py-4 lg:grid-cols-[1fr_auto]">
                <div>
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {formatPhone(n.e164)}
                    {n.is_primary ? <Badge tone="info" icon={null}>Primary</Badge> : null}
                    <StatusBadge kind="integration" status={n.is_sample && n.status === "live" ? "demo_only" : n.status} />
                    {n.is_sample ? <SampleBadge /> : null}
                  </p>
                  <p className="mt-0.5 text-xs text-navy/55">
                    {n.call_provider_accounts?.display_name ?? "No call provider"} · Updated {formatDateTime(n.updated_at, tz)}
                  </p>
                </div>
                <ActionForm action={updatePhoneNumber} className="flex flex-wrap items-end gap-2" showSuccess={false}>
                  <input type="hidden" name="phoneNumberId" value={n.id} />
                  <div>
                    <label htmlFor={`label-${n.id}`} className="mb-1 block text-xs font-medium text-navy/60">Label</label>
                    <Input id={`label-${n.id}`} name="label" defaultValue={n.label} maxLength={80} className="w-48" />
                    <FieldError name="label" />
                  </div>
                  <Checkbox id={`primary-${n.id}`} name="isPrimary" defaultChecked={n.is_primary} label="Primary" />
                  <SubmitButton variant="secondary">Save</SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={Phone} title="No numbers yet" description="RingFlow adds your numbers during onboarding." />
        )}
      </Card>
    </>
  );
}
