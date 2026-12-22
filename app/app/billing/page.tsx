import type { Metadata } from "next";
import { Suspense } from "react";
import { CreditCard, Receipt } from "lucide-react";
import { SampleBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, DetailList, UsageMeter } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { AccessDenied, EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { SampleDataBanner } from "@/components/workspace/sample-data-banner";
import { hasPermission, requireWorkspace } from "@/lib/auth/workspace";
import { getBilling } from "@/lib/data/billing";
import { getOrgTimezone } from "@/lib/data/common";
import { getSubscriptionSnapshot } from "@/lib/data/dashboard";
import { formatDate, formatDay } from "@/lib/dates";
import { formatMoney } from "@/lib/utils";

export const metadata: Metadata = { title: "Billing" };

export default function Page() {
  return (
    <Suspense fallback={<PageLoading label="Loading billing…" />}>
      <Billing />
    </Suspense>
  );
}

async function Billing() {
  const ws = await requireWorkspace();
  // Staff only see billing when a Client Admin granted Manage Billing. The tenant layer enforces the same rule.
  if (!hasPermission(ws, "manage_billing")) return <AccessDenied permission="Manage billing" />;
  let data: Awaited<ReturnType<typeof getBilling>>;
  let tz: string;
  try {
    [data, tz] = await Promise.all([getBilling(ws), getOrgTimezone(ws)]);
  } catch (error) {
    console.error("[billing]", error instanceof Error ? error.message : error);
    return <ErrorState />;
  }
  const snapshot = await getSubscriptionSnapshot(ws).catch((e: unknown) => {
    console.error("[billing] usage", e instanceof Error ? e.message : e);
    return null;
  });
  const { subscription: s, invoices, payments } = data;
  return (
    <>
      <PageHeader title="Billing" description="Your plan, usage this period, invoices and payments." />
      {ws.org.isSample ? <SampleDataBanner /> : null}
      <div className="mb-6 rounded-xl border border-line bg-white p-4 text-sm text-navy/70">
        <strong className="text-navy">Online payments aren&apos;t available yet.</strong> To change your plan or payment method, open a
        Billing ticket in Support.
      </div>

      {!s ? (
        <Card>
          <EmptyState icon={CreditCard} title="No subscription yet" description="RingFlow will set up your plan during onboarding." />
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader
              title={`${s.plan_name} plan`}
              description={`${formatMoney(s.price_amount, s.currency)} per ${s.billing_interval}`}
              action={
                <span className="flex items-center gap-2">
                  {s.is_sample ? <SampleBadge /> : null}
                  <StatusBadge kind="subscription" status={s.status} />
                </span>
              }
            />
            <CardBody className="space-y-4">
              <DetailList
                items={[
                  { label: "Subscription status", value: <StatusBadge kind="subscription" status={s.status} /> },
                  { label: "Current period", value: `${formatDay(s.current_period_start)} to ${formatDay(s.current_period_end)}` },
                  { label: s.cancel_at_period_end ? "Ends on" : "Renews on", value: formatDay(s.current_period_end) },
                  { label: "Included call minutes", value: snapshot ? `${snapshot.callMinutesAllowance.toLocaleString("en-GB")} per period` : "—" },
                  { label: "Included WhatsApp messages", value: snapshot ? `${snapshot.whatsappAllowance.toLocaleString("en-GB")} per period` : "—" },
                  { label: "Team member limit", value: snapshot ? String(snapshot.teamLimit) : "—" },
                ]}
              />
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" disabled title="Plan changes open with online payments">
                  Change plan
                </Button>
                <Button type="button" variant="secondary" disabled title="Payment methods open with online payments">
                  Update payment method
                </Button>
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Usage this period" description={`Since ${formatDay(s.current_period_start)}`} />
            <CardBody className="space-y-5">
              {snapshot ? (
                <>
                  <UsageMeter label="Call minutes" used={snapshot.callMinutesUsed} limit={snapshot.callMinutesAllowance} unit="min" />
                  <UsageMeter label="WhatsApp messages" used={snapshot.whatsappUsed} limit={snapshot.whatsappAllowance} unit="messages" />
                  <UsageMeter label="Team members" used={snapshot.teamMembers} limit={snapshot.teamLimit} unit="seats" />
                </>
              ) : (
                <ErrorState title="Usage isn't available right now" />
              )}
            </CardBody>
          </Card>
        </div>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Invoices" />
          {invoices.length ? (
            <Table caption="Invoices">
              <THead>
                <Th>Invoice</Th>
                <Th>Period</Th>
                <Th className="text-right">Amount</Th>
                <Th>Status</Th>
              </THead>
              <TBody>
                {invoices.map((i) => (
                  <tr key={i.id}>
                    <Td>
                      <span className="font-medium">{i.invoice_number}</span>
                      <span className="block text-xs text-navy/55">Issued {formatDate(i.issued_at, tz)}</span>
                      {i.is_sample ? <SampleBadge className="mt-1" /> : null}
                    </Td>
                    <Td className="text-xs whitespace-nowrap">
                      {formatDay(i.period_start, { year: false })} – {formatDay(i.period_end)}
                    </Td>
                    <Td className="text-right tabular-nums">{formatMoney(i.amount, i.currency)}</Td>
                    <Td><StatusBadge kind="invoice" status={i.status} /></Td>
                  </tr>
                ))}
              </TBody>
            </Table>
          ) : (
            <EmptyState icon={Receipt} title="No invoices yet" />
          )}
        </Card>
        <Card>
          <CardHeader title="Payment history" />
          {payments.length ? (
            <Table caption="Payment history">
              <THead>
                <Th>Date</Th>
                <Th>Invoice</Th>
                <Th>Method</Th>
                <Th className="text-right">Amount</Th>
                <Th>Status</Th>
              </THead>
              <TBody>
                {payments.map((p) => {
                  return (
                    <tr key={p.id}>
                      <Td className="whitespace-nowrap">
                        {formatDate(p.paid_at, tz)}
                        {p.is_sample ? <SampleBadge className="mt-1 block w-fit" /> : null}
                      </Td>
                      <Td className="text-xs">{p.invoice_number ?? "—"}</Td>
                      <Td className="text-xs">{p.method_label ?? "—"}</Td>
                      <Td className="text-right tabular-nums">{formatMoney(p.amount, p.currency)}</Td>
                      <Td><StatusBadge kind="payment" status={p.status} /></Td>
                    </tr>
                  );
                })}
              </TBody>
            </Table>
          ) : (
            <EmptyState icon={CreditCard} title="No payments yet" />
          )}
        </Card>
      </div>
      <p className="mt-4 text-xs text-navy/50">Amounts in {s?.currency ?? "GBP"}. Invoices are issued by RingFlow.</p>
    </>
  );
}
