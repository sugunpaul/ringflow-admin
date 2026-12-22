import "server-only";

import { tenantDb, type Workspace } from "@/lib/auth/workspace";
import { oid, toRow } from "@/lib/db/ids";
import { PAGE_SIZE, searchAny } from "@/lib/data/common";
import type { EnquirySource, EnquiryStatus } from "@/lib/validation/enquiry";

export interface EnquiryRow {
  id: string;
  call_id: string | null;
  customer_name: string;
  phone: string | null;
  email: string | null;
  source: EnquirySource;
  status: EnquiryStatus;
  assigned_to: string | null;
  notes: string | null;
  follow_up_date: string | null;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
}

export interface EnquiryFilters {
  q?: string;
  status?: EnquiryStatus;
  source?: EnquirySource;
  assigned?: string;
  page: number;
}

/** Admins see every enquiry; staff with view_enquiries see the ones assigned to them. */
export async function listEnquiries(ws: Workspace, f: EnquiryFilters) {
  const t = await tenantDb(ws);
  const filter: Record<string, unknown> = { ...searchAny(f.q, ["customerName", "phone", "email", "notes"]) };
  if (f.status) filter.status = f.status;
  if (f.source) filter.source = f.source;
  if (f.assigned === "unassigned") filter.assignedTo = null;
  else if (f.assigned && oid(f.assigned)) filter.assignedTo = oid(f.assigned);
  const [docs, total] = await Promise.all([
    t.find("enquiries", filter, { sort: { createdAt: -1 }, skip: (f.page - 1) * PAGE_SIZE, limit: PAGE_SIZE }),
    t.count("enquiries", filter),
  ]);
  return { rows: docs.map((d) => toRow<EnquiryRow>(d)), total };
}

export async function getEnquiry(ws: Workspace, id: string) {
  const t = await tenantDb(ws);
  const enquiryId = oid(id);
  if (!enquiryId) return null;
  const doc = await t.findOne("enquiries", { _id: enquiryId });
  if (!doc) return null;

  const [messages, consent, history] = await Promise.all([
    t.find("whatsapp_messages", { enquiryId }, { sort: { createdAt: 1 } }),
    t.find("consent_records", { $or: [{ enquiryId }, ...(doc.callId ? [{ callId: doc.callId }] : [])] }),
    t.find("audit_logs", { entityId: enquiryId }, { sort: { createdAt: -1 }, limit: 20 }),
  ]);
  return {
    enquiry: toRow<EnquiryRow>(doc),
    messages: messages.map((m) => toRow<{ id: string; direction: string; content: string; status: string; created_at: string; is_sample: boolean }>(m)),
    consent: consent.map((c) => toRow<{ id: string; status: string; channel: string; captured_at: string }>(c)),
    history: history.map((h) =>
      toRow<{ id: string; action: string; summary: string; details: { changed?: string[] }; actor_id: string | null; created_at: string }>(h),
    ),
  };
}
