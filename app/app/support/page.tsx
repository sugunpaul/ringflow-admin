import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LifeBuoy } from "lucide-react";
import { createTicket } from "@/app/actions/support";
import { ListFilters } from "@/components/filters/list-filters";
import { SampleBadge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { SubmitButton } from "@/components/ui/submit-button";
import { Pagination, TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ActionForm, FieldError } from "@/components/workspace/action-form";
import { SampleDataBanner } from "@/components/workspace/sample-data-banner";
import { requireWorkspace } from "@/lib/auth/workspace";
import { PAGE_SIZE, enumParam, getOrgTimezone, pageParam, param, searchTerm, type SearchParams } from "@/lib/data/common";
import { formatDateTime, formatRelative } from "@/lib/dates";
import { listTickets } from "@/lib/data/support";
import { titleCase } from "@/lib/utils";
import { TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_STATUSES } from "@/lib/validation/support";

export const metadata: Metadata = { title: "Support" };

export default function Page({ searchParams }: PageProps<"/app/support">) {
  return (
    <Suspense fallback={<PageLoading label="Loading support tickets…" />}>
      <Support searchParams={searchParams} />
    </Suspense>
  );
}

async function Support({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ws = await requireWorkspace();
  const params = await searchParams;
  const filters = {
    q: searchTerm(param(params, "q")),
    status: enumParam(params, "status", TICKET_STATUSES),
    priority: enumParam(params, "priority", TICKET_PRIORITIES),
    page: pageParam(params),
  };

  let data: Awaited<ReturnType<typeof listTickets>>["rows"];
  let count: number;
  let tz: string;
  try {
    const [list, zone] = await Promise.all([listTickets(ws, filters), getOrgTimezone(ws)]);
    ({ rows: data, total: count } = list);
    tz = zone;
  } catch (error) {
    console.error("[support]", error instanceof Error ? error.message : error);
    return <ErrorState />;
  }
  return (
    <>
      <PageHeader title="Support" description="Ask the RingFlow team for help and follow your requests." />
      {ws.org.isSample ? <SampleDataBanner /> : null}
      <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
        <Card>
          <ListFilters
            basePath="/app/support"
            search={{ value: filters.q, placeholder: "Search tickets" }}
            selects={[
              { name: "status", label: "Status", value: filters.status, options: TICKET_STATUSES.map((s) => ({ value: s, label: titleCase(s) })) },
              { name: "priority", label: "Priority", value: filters.priority, options: TICKET_PRIORITIES.map((s) => ({ value: s, label: titleCase(s) })) },
            ]}
          />
          {!data.length ? (
            <EmptyState icon={LifeBuoy} title="No tickets" description={filters.q || filters.status || filters.priority ? "Try clearing some filters." : "Open a ticket whenever you need help."} />
          ) : (
            <Table caption="Support tickets">
              <THead>
                <Th>Ticket</Th>
                <Th>Category</Th>
                <Th>Priority</Th>
                <Th>Status</Th>
                <Th>Last activity</Th>
              </THead>
              <TBody>
                {data.map((t) => (
                  <tr key={t.id} className="hover:bg-navy-50/50">
                    <Td>
                      <Link href={`/app/support/${t.id}`} className="font-medium hover:text-teal-700 hover:underline">
                        <span className="text-navy/50">#{t.number}</span> {t.subject}
                      </Link>
                      <span className="block text-xs text-navy/55">Opened {formatDateTime(t.created_at, tz)}</span>
                      {t.is_sample ? <SampleBadge className="mt-1" /> : null}
                    </Td>
                    <Td>{titleCase(t.category)}</Td>
                    <Td><StatusBadge kind="priority" status={t.priority} /></Td>
                    <Td><StatusBadge kind="ticket" status={t.status} /></Td>
                    <Td className="text-xs whitespace-nowrap text-navy/65">{formatRelative(t.last_reply_at ?? t.created_at)}</Td>
                  </tr>
                ))}
              </TBody>
            </Table>
          )}
          <Pagination page={filters.page} pageSize={PAGE_SIZE} total={count} basePath="/app/support" params={{ q: filters.q, status: filters.status, priority: filters.priority }} />
        </Card>

        <Card className="h-fit">
          <CardHeader title="Open a ticket" description="We reply within one working day." />
          <CardBody>
            <ActionForm action={createTicket} className="space-y-4">
              <Field id="subject" label="Subject">
                <Input id="subject" maxLength={160} required minLength={3} />
                <FieldError name="subject" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field id="category" label="Category">
                  <Select id="category" defaultValue="general" options={TICKET_CATEGORIES.map((c) => ({ value: c, label: titleCase(c) }))} />
                </Field>
                <Field id="priority" label="Priority">
                  <Select id="priority" defaultValue="normal" options={TICKET_PRIORITIES.map((p) => ({ value: p, label: titleCase(p) }))} />
                </Field>
              </div>
              <Field id="description" label="What do you need help with?">
                <Textarea id="description" rows={6} maxLength={5000} required />
                <FieldError name="description" />
              </Field>
              <SubmitButton className="w-full" pendingLabel="Opening ticket…">Open ticket</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
