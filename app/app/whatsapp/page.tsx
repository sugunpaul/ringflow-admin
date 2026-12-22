import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CheckCheck, Clock, MessageSquareOff, Send, TriangleAlert } from "lucide-react";
import { TimeSeriesChart } from "@/components/charts/time-series-chart";
import { DateRangeFilter } from "@/components/filters/date-range-filter";
import { ListFilters } from "@/components/filters/list-filters";
import { Badge, SampleBadge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, StatCard } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { AccessDenied, EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { Pagination, TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { SampleDataBanner } from "@/components/workspace/sample-data-banner";
import { hasPermission, isAdmin, requireWorkspace } from "@/lib/auth/workspace";
import { SERIES } from "@/lib/chart-colors";
import { PAGE_SIZE, enumParam, getOrgTimezone, pageParam, param, searchTerm, type SearchParams } from "@/lib/data/common";
import { MESSAGE_STATUSES, getDeliveryAnalytics, listMessages } from "@/lib/data/whatsapp";
import { formatDateTime, resolveRange } from "@/lib/dates";
import { formatNumber, formatPercent, formatPhone, titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "WhatsApp Messages" };

export default function Page({ searchParams }: PageProps<"/app/whatsapp">) {
  return (
    <Suspense fallback={<PageLoading label="Loading messages…" />}>
      <Messages searchParams={searchParams} />
    </Suspense>
  );
}

async function Messages({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ws = await requireWorkspace();
  if (!hasPermission(ws, "view_whatsapp")) return <AccessDenied permission="View WhatsApp" />;

  const params = await searchParams;
  const tz = await getOrgTimezone(ws);
  const range = resolveRange(params, tz, "30d");
  const filters = {
    q: searchTerm(param(params, "q")),
    status: enumParam(params, "status", MESSAGE_STATUSES),
    direction: enumParam(params, "direction", ["inbound", "outbound"] as const),
    page: pageParam(params),
  };

  let list: Awaited<ReturnType<typeof listMessages>>;
  let analytics: Awaited<ReturnType<typeof getDeliveryAnalytics>>;
  try {
    [list, analytics] = await Promise.all([listMessages(ws, range, filters), getDeliveryAnalytics(ws, range)]);
  } catch (error) {
    console.error("[whatsapp]", error);
    return <ErrorState />;
  }
  const s = analytics.summary;
  const attempted = s.messages_sent + s.messages_failed;
  const rangeParams = { range: range.key, from: range.key === "custom" ? range.fromYmd : undefined, to: range.key === "custom" ? range.toYmd : undefined };

  return (
    <>
      <PageHeader
        title="WhatsApp Messages"
        description={isAdmin(ws) ? "Follow-up messages sent to callers, and their replies." : "Conversations on calls and enquiries assigned to you."}
        actions={<Badge tone="neutral">Provider NOT CONNECTED: no live messages are sent</Badge>}
      />
      {ws.org.isSample ? <SampleDataBanner /> : null}
      <div className="mb-5">
        <DateRangeFilter value={range.key} from={range.fromYmd} to={range.toYmd} timezone={tz} />
      </div>

      <section aria-label="Delivery analytics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Sent" value={formatNumber(s.messages_sent)} icon={Send} accent="blue" hint={range.label} />
        <StatCard label="Delivered" value={formatNumber(s.messages_delivered)} icon={CheckCheck} accent="teal" hint={`${formatPercent(attempted ? (s.messages_delivered / attempted) * 100 : 0)} delivery success`} />
        <StatCard label="Failed" value={formatNumber(s.messages_failed)} icon={TriangleAlert} accent="red" hint={`${formatPercent(attempted ? (s.messages_failed / attempted) * 100 : 0)} of attempts`} />
        <StatCard label="Pending" value={formatNumber(s.messages_pending)} icon={Clock} hint="Waiting to be sent" />
      </section>

      <Card className="mt-6">
        <CardHeader title="Delivery by day" />
        <CardBody>
          <TimeSeriesChart
            title="WhatsApp messages per day by delivery status"
            data={analytics.daily.map((d) => ({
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

      <Card className="mt-6">
        <CardHeader title="Message history" description={range.label} />
        <ListFilters
          basePath="/app/whatsapp"
          hidden={rangeParams}
          search={{ value: filters.q, placeholder: "Search number, name or message" }}
          selects={[
            { name: "status", label: "Status", value: filters.status, options: MESSAGE_STATUSES.map((s) => ({ value: s, label: titleCase(s) })) },
            { name: "direction", label: "Direction", value: filters.direction, options: [{ value: "outbound", label: "Sent by us" }, { value: "inbound", label: "Customer replies" }] },
          ]}
        />
        {list.rows.length === 0 ? (
          <EmptyState icon={MessageSquareOff} title="No messages found" description="Try another date range or clear the filters." />
        ) : (
          <Table caption="WhatsApp messages">
            <THead>
              <Th>Customer</Th>
              <Th>Message</Th>
              <Th>Template</Th>
              <Th>Status</Th>
              <Th>Sent</Th>
              <Th>Related</Th>
            </THead>
            <TBody>
              {list.rows.map((m) => (
                <tr key={m.id} className="align-top hover:bg-navy-50/50">
                  <Td>
                    <span className="block font-medium">{m.customer_name ?? "Unknown"}</span>
                    <span className="block text-xs text-navy/55">{formatPhone(m.customer_number)}</span>
                    <span className="block text-xs text-navy/45">{m.direction === "inbound" ? "Customer reply" : "Sent by us"}</span>
                    {m.is_sample ? <SampleBadge className="mt-1" /> : null}
                  </Td>
                  <Td className="max-w-sm">
                    <p className="line-clamp-2 text-sm">{m.content}</p>
                    {m.failure_reason ? <p className="mt-0.5 text-xs text-red-700">{m.failure_reason}</p> : null}
                  </Td>
                  <Td className="text-xs">{m.whatsapp_templates?.name ? <code>{m.whatsapp_templates.name}</code> : "—"}</Td>
                  <Td><StatusBadge kind="message" status={m.status} /></Td>
                  <Td className="text-xs whitespace-nowrap">{formatDateTime(m.sent_at ?? m.created_at, tz)}</Td>
                  <Td className="text-xs whitespace-nowrap">
                    {m.call_id && hasPermission(ws, "view_calls") ? (
                      <Link href={`/app/calls/${m.call_id}`} className="block font-semibold text-teal-700 hover:underline">Call</Link>
                    ) : null}
                    {m.enquiry_id && hasPermission(ws, "view_enquiries") ? (
                      <Link href={`/app/enquiries/${m.enquiry_id}`} className="block font-semibold text-teal-700 hover:underline">Enquiry</Link>
                    ) : null}
                    {!m.call_id && !m.enquiry_id ? "—" : null}
                  </Td>
                </tr>
              ))}
            </TBody>
          </Table>
        )}
        <Pagination
          page={filters.page}
          pageSize={PAGE_SIZE}
          total={list.total}
          basePath="/app/whatsapp"
          params={{ ...rangeParams, q: filters.q, status: filters.status, direction: filters.direction }}
        />
      </Card>
    </>
  );
}
