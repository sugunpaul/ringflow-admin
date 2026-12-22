import "server-only";

import type { ObjectId } from "mongodb";
import { tenantDb, type Workspace } from "@/lib/auth/workspace";
import { oid, toRow } from "@/lib/db/ids";
import type { CallDoc } from "@/lib/db/schema";
import type { TenantDb } from "@/lib/db/tenant";
import { PAGE_SIZE, contains, searchAny } from "@/lib/data/common";
import { addDays, zonedDayStart } from "@/lib/dates";

export const CALL_STATUSES = ["answered", "missed", "busy", "failed", "in_progress"] as const;
export type CallStatus = (typeof CALL_STATUSES)[number];

export interface CallRow {
  id: string;
  caller_number: string;
  caller_name: string | null;
  status: CallStatus;
  direction: string;
  started_at: string;
  answered_at: string | null;
  ended_at: string | null;
  duration_seconds: number;
  assigned_to: string | null;
  notes: string | null;
  is_sample: boolean;
  phone_numbers: { label: string; e164: string } | null;
  call_workflows: { name: string } | null;
}

export interface CallFilters {
  q?: string;
  status?: CallStatus;
  number?: string;
  from?: string;
  to?: string;
  page: number;
}

/** Adds the business number and workflow name to each call (both looked up inside the same organization). */
async function withRefs(t: TenantDb, calls: CallDoc[]): Promise<CallRow[]> {
  const ids = (key: "phoneNumberId" | "workflowId") => calls.map((c) => c[key]).filter((v): v is ObjectId => Boolean(v));
  const [numbers, workflows] = await Promise.all([
    t.find("phone_numbers", { _id: { $in: ids("phoneNumberId") } }, { projection: { label: 1, e164: 1 } }),
    // Workflow names are shown to anyone who can see the call; read them org-wide only by id.
    t.has("manage_workflows") ? t.find("call_workflows", { _id: { $in: ids("workflowId") } }, { projection: { name: 1 } }) : Promise.resolve([]),
  ]);
  const num = new Map(numbers.map((n) => [n._id.toHexString(), { label: n.label, e164: n.e164 }]));
  const wf = new Map(workflows.map((w) => [w._id.toHexString(), { name: w.name }]));
  return calls.map((c) => ({
    ...toRow<Omit<CallRow, "phone_numbers" | "call_workflows">>({ ...c, phoneNumberId: undefined, workflowId: undefined }),
    phone_numbers: (c.phoneNumberId && num.get(c.phoneNumberId.toHexString())) || null,
    call_workflows: (c.workflowId && wf.get(c.workflowId.toHexString())) || null,
  }));
}

/** Calls in the open organization that the member may see (admins all, staff assigned to them). */
export async function listCalls(ws: Workspace, tz: string, f: CallFilters) {
  const t = await tenantDb(ws);
  const filter: Record<string, unknown> = { ...searchAny(f.q, ["callerNumber", "callerName", "notes"]) };
  if (f.status) filter.status = f.status;
  if (f.number) {
    const digits = f.number.replace(/[^\d+]/g, "");
    if (digits) filter.callerNumber = contains(digits);
  }
  const started: Record<string, Date> = {};
  if (f.from) started.$gte = zonedDayStart(f.from, tz);
  if (f.to) started.$lt = zonedDayStart(addDays(f.to, 1), tz);
  if (Object.keys(started).length) filter.startedAt = started;

  const [docs, total] = await Promise.all([
    t.find("calls", filter, { sort: { startedAt: -1 }, skip: (f.page - 1) * PAGE_SIZE, limit: PAGE_SIZE }),
    t.count("calls", filter),
  ]);
  return { rows: await withRefs(t, docs), total };
}

export async function getCall(ws: Workspace, id: string) {
  const t = await tenantDb(ws);
  const callId = oid(id);
  if (!callId) return null;
  const doc = await t.findOne("calls", { _id: callId });
  if (!doc) return null;

  // Each related collection applies its own access rules: staff may not see all of them.
  const [[call], events, consent, enquiries, messages] = await Promise.all([
    withRefs(t, [doc]),
    t.find("call_events", { callId }, { sort: { occurredAt: 1 } }),
    t.find("consent_records", { callId }, { sort: { capturedAt: 1 } }),
    t.find("enquiries", { callId }),
    t.find("whatsapp_messages", { callId }, { sort: { createdAt: 1 } }),
  ]);
  return {
    call: call!,
    events: events.map((e) => toRow<{ id: string; event_type: string; label: string; occurred_at: string }>(e)),
    consent: consent.map((c) =>
      toRow<{ id: string; status: string; channel: string; captured_via: string; captured_at: string; customer_number: string; is_sample: boolean }>(c),
    ),
    enquiries: enquiries.map((e) => toRow<{ id: string; customer_name: string; status: string; source: string; created_at: string; is_sample: boolean }>(e)),
    messages: messages.map((m) =>
      toRow<{ id: string; direction: string; content: string; status: string; created_at: string; failure_reason: string | null; is_sample: boolean }>(m),
    ),
  };
}
