import "server-only";

import { tenantDb, type Workspace } from "@/lib/auth/workspace";
import { oid, toRow } from "@/lib/db/ids";
import { PAGE_SIZE, searchAny } from "@/lib/data/common";

export interface TicketRow {
  id: string;
  number: number;
  subject: string;
  description: string;
  category: string;
  priority: string;
  status: string;
  created_by: string | null;
  last_reply_at: string | null;
  created_at: string;
  updated_at: string;
  is_sample: boolean;
}

/** Any member of the organization can see its tickets. */
export async function listTickets(ws: Workspace, f: { q?: string; status?: string; priority?: string; page: number }) {
  const t = await tenantDb(ws);
  const filter: Record<string, unknown> = { ...searchAny(f.q, ["subject", "description"]) };
  if (f.status) filter.status = f.status;
  if (f.priority) filter.priority = f.priority;
  const [docs, total] = await Promise.all([
    t.find("support_tickets", filter, { sort: { updatedAt: -1 }, skip: (f.page - 1) * PAGE_SIZE, limit: PAGE_SIZE }),
    t.count("support_tickets", filter),
  ]);
  return { rows: docs.map((d) => toRow<TicketRow>(d)), total };
}

export async function getTicket(ws: Workspace, id: string) {
  const t = await tenantDb(ws);
  const ticketId = oid(id);
  if (!ticketId) return null;
  const ticket = await t.findOne("support_tickets", { _id: ticketId });
  if (!ticket) return null;
  const replies = await t.find("support_replies", { ticketId }, { sort: { createdAt: 1 } });
  return {
    ticket: toRow<TicketRow>(ticket),
    replies: replies.map((r) => ({
      id: r._id.toHexString(),
      author_type: r.authorType,
      author_name: r.authorName,
      body: r.body,
      created_at: r.createdAt.toISOString(),
    })),
  };
}
