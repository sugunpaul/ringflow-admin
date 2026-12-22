import type { Metadata } from "next";
import { Suspense } from "react";
import { Download } from "lucide-react";
import { BreakdownBars } from "@/components/charts/breakdown-bars";
import { TimeSeriesChart } from "@/components/charts/time-series-chart";
import { DateRangeFilter } from "@/components/filters/date-range-filter";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, StatCard } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { AccessDenied, EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { SampleDataBanner } from "@/components/workspace/sample-data-banner";
import { ROLE_LABELS, type MemberRole } from "@/lib/auth/permissions";
import { hasPermission, requireWorkspace } from "@/lib/auth/workspace";
import { SERIES } from "@/lib/chart-colors";
import { getOrgTimezone, type SearchParams } from "@/lib/data/common";
import { getReport } from "@/lib/data/reports";
import { formatRelative, resolveRange, type DateRange } from "@/lib/dates";
import { formatDuration, formatNumber, formatPercent, titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Reports" };

export default function Page({ searchParams }: PageProps<"/app/reports">) {
  return (
    <Suspense fallback={<PageLoading label="Building your reports…" />}>
      <Reports searchParams={searchParams} />
    </Suspense>
  );
}

function ExportLink({ range, kind, label }: { range: DateRange; kind: string; label: string }) {
  const q = new URLSearchParams({ kind, range: range.key, from: range.fromYmd, to: range.toYmd });
  return (
    <a href={`/api/v1/reports/export?${q}`} className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline" download>
      <Download aria-hidden className="size-4" /> {label}
    </a>
  );
}

const toItems = (rec: Record<string, number>, order: readonly string[]) =>
  order.map((k) => ({ label: titleCase(k), value: rec[k] ?? 0 }));

async function Reports({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ws = await requireWorkspace();
  if (!hasPermission(ws, "view_reports")) return <AccessDenied permission="View reports" />;
  const params = await searchParams;
  const tz = await getOrgTimezone(ws);
  const range = resolveRange(params, tz, "30d");

  let r: Awaited<ReturnType<typeof getReport>>;
  try {
    r = await getReport(ws, range);
  } catch (error) {
    console.error("[reports]", error);
    return <ErrorState />;
  }


  return (
    <>
      <PageHeader
        title="Reports"
        description={`Performance across ${ws.org.name}, ${range.label.toLowerCase()}.`}
        actions={<ExportLink range={range} kind="daily" label="Export daily CSV" />}
      />
      {ws.org.isSample ? <SampleDataBanner /> : null}
      <div className="mb-5">
        <DateRangeFilter value={range.key} from={range.fromYmd} to={range.toYmd} timezone={tz} />
      </div>

      <section aria-label="Headline figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Calls" value={formatNumber(r.calls.total)} hint={`${formatNumber(r.calls.total_minutes)} minutes in total`} />
        <StatCard label="Answer rate" value={formatPercent(r.calls.answer_rate)} accent="teal" hint={`Average answered call ${formatDuration(r.calls.avg_duration_seconds)}`} />
        <StatCard label="Enquiry conversion" value={formatPercent(r.enquiries.conversion_rate)} accent="blue" hint={`${formatNumber(r.enquiries.total)} enquiries · ${formatNumber(r.enquiries.overdue_follow_ups)} overdue follow-ups`} />
        <StatCard label="WhatsApp delivery rate" value={formatPercent(r.whatsapp.delivery_rate)} accent="teal" hint={`${formatNumber(r.whatsapp.total)} messages · ${formatNumber(r.consent.granted)} consents granted`} />
      </section>

      <h2 className="mt-8 mb-3 text-lg font-bold">Call reports</h2>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Calls per day" description="Answered and missed" />
          <CardBody>
            <TimeSeriesChart
              title="Calls per day, answered and missed"
              data={r.daily.map((d) => ({ day: d.day, values: { answered: d.answered, missed: d.missed, other: Math.max(0, d.calls - d.answered - d.missed) } }))}
              series={[
                { key: "answered", label: "Answered", color: SERIES.teal },
                { key: "missed", label: "Missed", color: SERIES.amber },
                { key: "other", label: "Busy, failed or in progress", color: SERIES.neutral },
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Calls by outcome" />
          <CardBody>
            {r.calls.total ? (
              <BreakdownBars items={toItems(r.calls.by_status, ["answered", "missed", "busy", "failed", "in_progress"])} />
            ) : (
              <EmptyState title="No calls in this period" />
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Call length" description="All calls" />
          <CardBody>
            {r.calls.total ? <BreakdownBars items={r.calls.duration_buckets.map((b) => ({ label: b.label, value: b.count }))} /> : <EmptyState title="No calls in this period" />}
          </CardBody>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="Busiest hours" description={`The eight busiest hours of the day, ${tz}`} />
          <CardBody>
            {r.calls.total ? (
              <BreakdownBars
                items={[...r.calls.by_hour]
                  .sort((a, b) => b.count - a.count)
                  .slice(0, 8)
                  .map((h) => ({ label: `${String(h.hour).padStart(2, "0")}:00 – ${String((h.hour + 1) % 24).padStart(2, "0")}:00`, value: h.count }))}
              />
            ) : (
              <EmptyState title="No calls in this period" />
            )}
          </CardBody>
        </Card>
      </div>

      <h2 className="mt-8 mb-3 text-lg font-bold">Enquiry reports</h2>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Enquiries by status" />
          <CardBody>
            {r.enquiries.total ? (
              <BreakdownBars items={toItems(r.enquiries.by_status, ["new", "contacted", "in_progress", "converted", "closed"])} />
            ) : (
              <EmptyState title="No enquiries in this period" />
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Enquiries by source" />
          <CardBody>
            {r.enquiries.total ? (
              <BreakdownBars items={Object.entries(r.enquiries.by_source).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: titleCase(k), value: v }))} />
            ) : (
              <EmptyState title="No enquiries in this period" />
            )}
          </CardBody>
        </Card>
      </div>

      <h2 className="mt-8 mb-3 text-lg font-bold">WhatsApp reports</h2>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Messages per day by delivery status" />
          <CardBody>
            <TimeSeriesChart
              title="WhatsApp messages per day by delivery status"
              data={r.daily.map((d) => ({
                day: d.day,
                values: { delivered: d.messages_delivered, sent: Math.max(0, d.messages_sent - d.messages_delivered), failed: d.messages_failed },
              }))}
              series={[
                { key: "delivered", label: "Delivered", color: SERIES.teal },
                { key: "sent", label: "Sent, not yet delivered", color: SERIES.indigo },
                { key: "failed", label: "Failed", color: SERIES.critical },
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Delivery by template" action={<ExportLink range={range} kind="templates" label="CSV" />} />
          {r.whatsapp.by_template.length ? (
            <Table caption="WhatsApp delivery by template">
              <THead>
                <Th>Template</Th>
                <Th className="text-right">Sent</Th>
                <Th className="text-right">Delivered</Th>
                <Th className="text-right">Failed</Th>
              </THead>
              <TBody>
                {r.whatsapp.by_template.map((t) => (
                  <tr key={t.template}>
                    <Td><code className="text-xs">{t.template}</code></Td>
                    <Td className="text-right tabular-nums">{formatNumber(t.sent)}</Td>
                    <Td className="text-right tabular-nums">{formatNumber(t.delivered)}</Td>
                    <Td className="text-right tabular-nums">{formatNumber(t.failed)}</Td>
                  </tr>
                ))}
              </TBody>
            </Table>
          ) : (
            <EmptyState title="No messages in this period" />
          )}
        </Card>
      </div>

      <h2 className="mt-8 mb-3 text-lg font-bold">Staff activity</h2>
      <Card>
        <CardHeader title="Team performance" description={range.label} action={<ExportLink range={range} kind="staff" label="CSV" />} />
        {r.staff.length ? (
          <Table caption="Staff activity">
            <THead>
              <Th>Name</Th>
              <Th>Role</Th>
              <Th>Status</Th>
              <Th className="text-right">Calls assigned</Th>
              <Th className="text-right">Enquiries assigned</Th>
              <Th className="text-right">Converted</Th>
              <Th className="text-right">Actions</Th>
              <Th>Last active</Th>
            </THead>
            <TBody>
              {r.staff.map((s) => (
                <tr key={s.user_id}>
                  <Td className="font-medium">{s.name}</Td>
                  <Td>{ROLE_LABELS[s.role as MemberRole] ?? s.role}</Td>
                  <Td><StatusBadge kind="member" status={s.status} /></Td>
                  <Td className="text-right tabular-nums">{formatNumber(s.calls_assigned)}</Td>
                  <Td className="text-right tabular-nums">{formatNumber(s.enquiries_assigned)}</Td>
                  <Td className="text-right tabular-nums">{formatNumber(s.enquiries_converted)}</Td>
                  <Td className="text-right tabular-nums">{formatNumber(s.actions)}</Td>
                  <Td className="text-xs whitespace-nowrap text-navy/65">{formatRelative(s.last_active_at)}</Td>
                </tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="No team members" />
        )}
      </Card>
    </>
  );
}
