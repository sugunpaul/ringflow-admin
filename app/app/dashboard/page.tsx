import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  CheckCheck,
  MessageCircle,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  Send,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { BreakdownBars } from "@/components/charts/breakdown-bars";
import { TimeSeriesChart } from "@/components/charts/time-series-chart";
import { DateRangeFilter } from "@/components/filters/date-range-filter";
import { SampleBadge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, StatCard, UsageMeter } from "@/components/ui/card";
import { FormAlert } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { SampleDataBanner } from "@/components/workspace/sample-data-banner";
import { can } from "@/lib/auth/permissions";
import { isAdmin, requireWorkspace } from "@/lib/auth/workspace";
import { SERIES } from "@/lib/chart-colors";
import { getOrgTimezone, param, type SearchParams } from "@/lib/data/common";
import { getDashboard } from "@/lib/data/dashboard";
import { formatDate, formatDateTime, formatDay, resolveRange } from "@/lib/dates";
import { formatDuration, formatNumber, formatPercent, formatPhone, titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

export default function Page({ searchParams }: PageProps<"/app/dashboard">) {
  return (
    <Suspense fallback={<PageLoading label="Loading your dashboard…" />}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ws = await requireWorkspace();
  const params = await searchParams;
  const tz = await getOrgTimezone(ws);
  const range = resolveRange(params, tz, "30d");

  let data: Awaited<ReturnType<typeof getDashboard>>;
  try {
    data = await getDashboard(ws, range);
  } catch (error) {
    console.error("[dashboard]", error);
    return <ErrorState />;
  }
  const s = data.summary;
  const answerRate = s.total_calls ? (s.answered_calls / s.total_calls) * 100 : 0;
  const deliveryBase = s.messages_delivered + s.messages_failed + (s.messages_sent - s.messages_delivered);
  const deliveryRate = deliveryBase ? (s.messages_delivered / deliveryBase) * 100 : 0;
  const admin = isAdmin(ws);
  const firstName = ws.user.fullName.split(" ")[0];

  return (
    <>
      <PageHeader
        title={firstName ? `Welcome back, ${firstName}` : "Dashboard"}
        description={
          admin
            ? `Activity across ${ws.org.name} for ${range.label.toLowerCase()}.`
            : "Showing calls, enquiries and messages assigned to you."
        }
      />
      {ws.org.isSample ? <SampleDataBanner /> : null}
      {param(params, "password_updated") ? (
        <div className="mb-4">
          <FormAlert tone="success">Your password has been saved.</FormAlert>
        </div>
      ) : null}

      <div className="mb-5">
        <DateRangeFilter value={range.key} from={range.fromYmd} to={range.toYmd} timezone={tz} />
      </div>

      <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total calls" value={formatNumber(s.total_calls)} icon={PhoneIncoming} hint={range.label} />
        <StatCard label="Calls today" value={formatNumber(s.calls_today)} icon={PhoneCall} accent="blue" hint={`Since midnight, ${tz}`} />
        <StatCard label="Answered calls" value={formatNumber(s.answered_calls)} icon={CheckCheck} accent="teal" hint={`${formatPercent(answerRate)} answer rate`} />
        <StatCard label="Missed calls" value={formatNumber(s.missed_calls)} icon={PhoneMissed} accent="amber" hint={`${formatNumber(s.busy_calls + s.failed_calls)} busy or failed`} />
        <StatCard label="Consent granted" value={formatNumber(s.consent_granted)} icon={ShieldCheck} accent="teal" hint="Callers who agreed to WhatsApp follow-up" />
        <StatCard label="WhatsApp messages sent" value={formatNumber(s.messages_sent)} icon={Send} accent="blue" hint={`${formatNumber(s.messages_pending)} pending`} />
        <StatCard label="Delivered messages" value={formatNumber(s.messages_delivered)} icon={MessageCircle} accent="teal" hint={`${formatPercent(deliveryRate)} delivery rate`} />
        <StatCard label="Failed messages" value={formatNumber(s.messages_failed)} icon={TriangleAlert} accent="red" hint="Check the WhatsApp page for reasons" />
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Daily call activity" description="Calls each day by outcome" />
          <CardBody>
            <TimeSeriesChart
              title="Daily call activity by outcome"
              data={data.daily.map((d) => ({ day: d.day, values: { answered: d.answered, missed: d.missed, other: d.other_unanswered } }))}
              series={[
                { key: "answered", label: "Answered", color: SERIES.teal },
                { key: "missed", label: "Missed", color: SERIES.amber },
                { key: "other", label: "Busy or failed", color: SERIES.neutral },
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Calls overview" description={range.label} />
          <CardBody>
            {s.total_calls ? (
              <BreakdownBars
                items={[
                  { label: "Answered", value: s.answered_calls },
                  { label: "Missed", value: s.missed_calls },
                  { label: "Busy", value: s.busy_calls },
                  { label: "Failed", value: s.failed_calls },
                  { label: "In progress", value: s.in_progress_calls },
                ]}
              />
            ) : (
              <EmptyState title="No calls yet" description="Calls will appear here once your number receives them." />
            )}
          </CardBody>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="Incoming vs answered calls" />
          <CardBody>
            <TimeSeriesChart
              mode="line"
              title="Incoming versus answered calls per day"
              data={data.daily.map((d) => ({ day: d.day, values: { incoming: d.calls, answered: d.answered } }))}
              series={[
                { key: "incoming", label: "Incoming", color: SERIES.indigo },
                { key: "answered", label: "Answered", color: SERIES.teal },
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="WhatsApp delivery" description="Follow-up messages each day" />
          <CardBody>
            <TimeSeriesChart
              title="WhatsApp messages per day by delivery status"
              height={260}
              data={data.daily.map((d) => ({
                day: d.day,
                values: { delivered: d.messages_delivered, sent: d.messages_sent - d.messages_delivered, failed: d.messages_failed },
              }))}
              series={[
                { key: "delivered", label: "Delivered", color: SERIES.teal },
                { key: "sent", label: "Sent, not yet delivered", color: SERIES.indigo },
                { key: "failed", label: "Failed", color: SERIES.critical },
              ]}
            />
          </CardBody>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {can(ws.member, "view_calls") ? (
          <Card>
            <CardHeader title="Recent calls" action={<Link href="/app/calls" className="text-sm font-semibold text-teal-700 hover:underline">View all</Link>} />
            {data.recentCalls.length ? (
              <ul className="divide-y divide-line">
                {data.recentCalls.map((c) => (
                  <li key={c.id}>
                    <Link href={`/app/calls/${c.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-navy-50">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{c.caller_name ?? formatPhone(c.caller_number)}</span>
                        <span className="block text-xs text-navy/55">
                          {formatDateTime(c.started_at, tz)} · {formatDuration(c.duration_seconds)}
                        </span>
                      </span>
                      <StatusBadge kind="call" status={c.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No calls" description={admin ? "No calls yet." : "No calls are assigned to you yet."} />
            )}
          </Card>
        ) : null}
        {can(ws.member, "view_enquiries") ? (
          <Card>
            <CardHeader title="Recent enquiries" action={<Link href="/app/enquiries" className="text-sm font-semibold text-teal-700 hover:underline">View all</Link>} />
            {data.recentEnquiries.length ? (
              <ul className="divide-y divide-line">
                {data.recentEnquiries.map((e) => (
                  <li key={e.id}>
                    <Link href={`/app/enquiries/${e.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-navy-50">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{e.customer_name}</span>
                        <span className="block text-xs text-navy/55">
                          {titleCase(e.source)} · {formatDate(e.created_at, tz)}
                          {e.follow_up_date ? ` · Follow up ${formatDay(e.follow_up_date, { year: false })}` : ""}
                        </span>
                      </span>
                      <StatusBadge kind="enquiry" status={e.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No enquiries" description={admin ? "No enquiries yet." : "No enquiries are assigned to you yet."} />
            )}
          </Card>
        ) : null}
        {can(ws.member, "view_whatsapp") ? (
          <Card>
            <CardHeader title="Recent WhatsApp activity" action={<Link href="/app/whatsapp" className="text-sm font-semibold text-teal-700 hover:underline">View all</Link>} />
            {data.recentMessages.length ? (
              <ul className="divide-y divide-line">
                {data.recentMessages.map((m) => (
                  <li key={m.id} className="px-5 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="truncate text-sm font-medium">
                        {m.direction === "inbound" ? "From " : "To "}
                        {m.customer_name ?? formatPhone(m.customer_number)}
                      </span>
                      <StatusBadge kind="message" status={m.status} />
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-xs text-navy/60">{m.content}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No messages" description="WhatsApp follow-ups will appear here." />
            )}
          </Card>
        ) : null}
      </div>

      {data.integrations || data.subscription ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          {data.integrations ? (
            <Card>
              <CardHeader title="Integration health" action={<Link href="/app/integrations" className="text-sm font-semibold text-teal-700 hover:underline">Manage</Link>} />
              <ul className="divide-y divide-line">
                {data.integrations.map((i) => (
                  <li key={i.name} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                    <span>
                      <span className="block text-sm font-medium">{i.name}</span>
                      <span className="block text-xs text-navy/55">{i.kind}</span>
                    </span>
                    <span className="flex gap-1.5">
                      <StatusBadge kind="integration" status={i.isDemo && i.status === "live" ? "demo_only" : i.status} />
                      <StatusBadge kind="health" status={i.health} />
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {data.subscription ? (
            <Card>
              <CardHeader
                title="Subscription"
                description={
                  <>
                    {data.subscription.planName} plan · renews {formatDay(data.subscription.periodEnd)}
                  </>
                }
                action={
                  <span className="flex items-center gap-2">
                    {data.subscription.isSample ? <SampleBadge /> : null}
                    <StatusBadge kind="subscription" status={data.subscription.status} />
                  </span>
                }
              />
              <CardBody className="space-y-4">
                <UsageMeter label="Call minutes" used={data.subscription.callMinutesUsed} limit={data.subscription.callMinutesAllowance} unit="min" />
                <UsageMeter label="WhatsApp messages" used={data.subscription.whatsappUsed} limit={data.subscription.whatsappAllowance} unit="messages" />
                <UsageMeter label="Team members" used={data.subscription.teamMembers} limit={data.subscription.teamLimit} unit="seats" />
              </CardBody>
            </Card>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
