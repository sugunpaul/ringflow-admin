import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PhoneOff } from "lucide-react";
import { ListFilters } from "@/components/filters/list-filters";
import { SampleBadge, StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { AccessDenied, EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { Pagination, TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { SampleDataBanner } from "@/components/workspace/sample-data-banner";
import { hasPermission, isAdmin, requireWorkspace } from "@/lib/auth/workspace";
import { CALL_STATUSES, listCalls } from "@/lib/data/calls";
import { PAGE_SIZE, dateParam, enumParam, getMemberDirectory, getOrgTimezone, pageParam, param, searchTerm, type SearchParams } from "@/lib/data/common";
import { formatDateTime } from "@/lib/dates";
import { formatDuration, formatPhone, titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Calls" };

export default function Page({ searchParams }: PageProps<"/app/calls">) {
  return (
    <Suspense fallback={<PageLoading label="Loading calls…" />}>
      <Calls searchParams={searchParams} />
    </Suspense>
  );
}

async function Calls({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ws = await requireWorkspace();
  if (!hasPermission(ws, "view_calls")) return <AccessDenied permission="View calls" />;

  const params = await searchParams;
  const tz = await getOrgTimezone(ws);
  const filters = {
    q: searchTerm(param(params, "q")),
    status: enumParam(params, "status", CALL_STATUSES),
    number: searchTerm(param(params, "number")),
    from: dateParam(params, "from"),
    to: dateParam(params, "to"),
    page: pageParam(params),
  };

  let result: Awaited<ReturnType<typeof listCalls>>;
  let directory: Awaited<ReturnType<typeof getMemberDirectory>>;
  try {
    [result, directory] = await Promise.all([listCalls(ws, tz, filters), getMemberDirectory(ws)]);
  } catch (error) {
    console.error("[calls]", error);
    return <ErrorState />;
  }

  return (
    <>
      <PageHeader
        title="Calls"
        description={isAdmin(ws) ? "Every call to your business numbers." : "Calls assigned to you."}
      />
      {ws.org.isSample ? <SampleDataBanner /> : null}
      <Card>
        <ListFilters
          basePath="/app/calls"
          search={{ value: filters.q, placeholder: "Search caller name or notes" }}
          texts={[{ name: "number", label: "Caller number", value: filters.number, inputMode: "tel" }]}
          selects={[
            { name: "status", label: "Status", value: filters.status, options: CALL_STATUSES.map((s) => ({ value: s, label: titleCase(s) })) },
          ]}
          dates={{ from: filters.from, to: filters.to }}
        />
        {result.rows.length === 0 ? (
          <EmptyState
            icon={PhoneOff}
            title="No calls found"
            description={filters.q || filters.number || filters.status || filters.from || filters.to ? "Try clearing some filters." : "Calls will appear here once your number receives them."}
          />
        ) : (
          <Table caption="Calls">
            <THead>
              <Th>Caller</Th>
              <Th>Status</Th>
              <Th>Started</Th>
              <Th>Duration</Th>
              <Th>Business number</Th>
              <Th>Assigned to</Th>
            </THead>
            <TBody>
              {result.rows.map((c) => (
                <tr key={c.id} className="hover:bg-navy-50/50">
                  <Td>
                    <Link href={`/app/calls/${c.id}`} className="font-medium text-navy hover:text-teal-700 hover:underline">
                      {c.caller_name ?? "Unknown caller"}
                    </Link>
                    <span className="block text-xs text-navy/55">{formatPhone(c.caller_number)}</span>
                    {c.is_sample ? <SampleBadge className="mt-1" /> : null}
                  </Td>
                  <Td><StatusBadge kind="call" status={c.status} /></Td>
                  <Td className="whitespace-nowrap">{formatDateTime(c.started_at, tz)}</Td>
                  <Td className="tabular-nums">{formatDuration(c.duration_seconds)}</Td>
                  <Td className="text-navy/70">{c.phone_numbers?.label ?? "—"}</Td>
                  <Td className="text-navy/70">{c.assigned_to ? (directory.get(c.assigned_to)?.name ?? "Team member") : "Unassigned"}</Td>
                </tr>
              ))}
            </TBody>
          </Table>
        )}
        <Pagination
          page={filters.page}
          pageSize={PAGE_SIZE}
          total={result.total}
          basePath="/app/calls"
          params={{ q: filters.q, number: filters.number, status: filters.status, from: filters.from, to: filters.to }}
        />
      </Card>
    </>
  );
}
