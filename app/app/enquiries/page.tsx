import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Inbox, Plus } from "lucide-react";
import { ListFilters } from "@/components/filters/list-filters";
import { SampleBadge, StatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { AccessDenied, EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { Pagination, TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { SampleDataBanner } from "@/components/workspace/sample-data-banner";
import { hasPermission, isAdmin, requireWorkspace } from "@/lib/auth/workspace";
import { PAGE_SIZE, enumParam, getMemberDirectory, getOrgTimezone, pageParam, param, searchTerm, idParam, type SearchParams } from "@/lib/data/common";
import { listEnquiries } from "@/lib/data/enquiries";
import { formatDate, formatDay, ymdInTz } from "@/lib/dates";
import { ENQUIRY_SOURCES, ENQUIRY_STATUSES } from "@/lib/validation/enquiry";
import { formatPhone, titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Enquiries" };

export default function Page({ searchParams }: PageProps<"/app/enquiries">) {
  return (
    <Suspense fallback={<PageLoading label="Loading enquiries…" />}>
      <Enquiries searchParams={searchParams} />
    </Suspense>
  );
}

async function Enquiries({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ws = await requireWorkspace();
  if (!hasPermission(ws, "view_enquiries")) return <AccessDenied permission="View enquiries" />;

  const params = await searchParams;
  const admin = isAdmin(ws);
  const assignedParam = param(params, "assigned");
  const filters = {
    q: searchTerm(param(params, "q")),
    status: enumParam(params, "status", ENQUIRY_STATUSES),
    source: enumParam(params, "source", ENQUIRY_SOURCES),
    assigned: admin ? (assignedParam === "unassigned" ? "unassigned" : idParam(assignedParam)) : undefined,
    page: pageParam(params),
  };

  let result: Awaited<ReturnType<typeof listEnquiries>>;
  let directory: Awaited<ReturnType<typeof getMemberDirectory>>;
  let tz: string;
  try {
    [result, directory, tz] = await Promise.all([listEnquiries(ws, filters), getMemberDirectory(ws), getOrgTimezone(ws)]);
  } catch (error) {
    console.error("[enquiries]", error);
    return <ErrorState />;
  }
  const today = ymdInTz(new Date(), tz);

  return (
    <>
      <PageHeader
        title="Enquiries"
        description={admin ? "Every customer enquiry for your business." : "Enquiries assigned to you."}
        actions={
          hasPermission(ws, "manage_enquiries") ? (
            <ButtonLink href="/app/enquiries/new">
              <Plus aria-hidden className="size-4" /> New enquiry
            </ButtonLink>
          ) : null
        }
      />
      {ws.org.isSample ? <SampleDataBanner /> : null}
      <Card>
        <ListFilters
          basePath="/app/enquiries"
          search={{ value: filters.q, placeholder: "Search name, phone, email or notes" }}
          selects={[
            { name: "status", label: "Status", value: filters.status, options: ENQUIRY_STATUSES.map((s) => ({ value: s, label: titleCase(s) })) },
            { name: "source", label: "Source", value: filters.source, options: ENQUIRY_SOURCES.map((s) => ({ value: s, label: titleCase(s) })) },
            ...(admin
              ? [
                  {
                    name: "assigned",
                    label: "Assigned",
                    value: filters.assigned,
                    options: [
                      { value: "unassigned", label: "Unassigned" },
                      ...[...directory.entries()].map(([id, m]) => ({ value: id, label: m.name })),
                    ],
                  },
                ]
              : []),
          ]}
        />
        {result.rows.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="No enquiries found"
            description={filters.q || filters.status || filters.source || filters.assigned ? "Try clearing some filters." : "New enquiries from calls and WhatsApp will appear here."}
          />
        ) : (
          <Table caption="Enquiries">
            <THead>
              <Th>Customer</Th>
              <Th>Contact</Th>
              <Th>Source</Th>
              <Th>Status</Th>
              <Th>Received</Th>
              <Th>Follow-up</Th>
              <Th>Assigned staff</Th>
            </THead>
            <TBody>
              {result.rows.map((e) => {
                const overdue = e.follow_up_date && e.follow_up_date < today && ["new", "contacted", "in_progress"].includes(e.status);
                return (
                  <tr key={e.id} className="hover:bg-navy-50/50">
                    <Td>
                      <Link href={`/app/enquiries/${e.id}`} className="font-medium text-navy hover:text-teal-700 hover:underline">
                        {e.customer_name}
                      </Link>
                      {e.notes ? <span className="block max-w-xs truncate text-xs text-navy/55">{e.notes}</span> : null}
                      {e.is_sample ? <SampleBadge className="mt-1" /> : null}
                    </Td>
                    <Td className="text-xs">
                      <span className="block">{formatPhone(e.phone)}</span>
                      <span className="block text-navy/55">{e.email ?? ""}</span>
                    </Td>
                    <Td className="whitespace-nowrap">{titleCase(e.source)}</Td>
                    <Td><StatusBadge kind="enquiry" status={e.status} /></Td>
                    <Td className="whitespace-nowrap">{formatDate(e.created_at, tz)}</Td>
                    <Td className="whitespace-nowrap">
                      {e.follow_up_date ? (
                        <span className={overdue ? "font-semibold text-red-700" : undefined}>
                          {formatDay(e.follow_up_date)}
                          {overdue ? " · overdue" : ""}
                        </span>
                      ) : (
                        "—"
                      )}
                    </Td>
                    <Td className="text-navy/70">{e.assigned_to ? (directory.get(e.assigned_to)?.name ?? "Team member") : "Unassigned"}</Td>
                  </tr>
                );
              })}
            </TBody>
          </Table>
        )}
        <Pagination
          page={filters.page}
          pageSize={PAGE_SIZE}
          total={result.total}
          basePath="/app/enquiries"
          params={{ q: filters.q, status: filters.status, source: filters.source, assigned: filters.assigned }}
        />
      </Card>
    </>
  );
}
