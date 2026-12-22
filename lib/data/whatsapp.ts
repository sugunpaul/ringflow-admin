import "server-only";

import { tenantDb, type Workspace } from "@/lib/auth/workspace";
import { toRow } from "@/lib/db/ids";
import { PAGE_SIZE, getOrgTimezone, searchAny } from "@/lib/data/common";
import { dashboardDaily, dashboardSummary } from "@/lib/data/metrics";
import type { DateRange } from "@/lib/dates";

export const MESSAGE_STATUSES = ["pending", "sent", "delivered", "failed"] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export interface MessageRow {
  id: string;
  customer_number: string;
  customer_name: string | null;
  direction: "inbound" | "outbound";
  content: string;
  status: MessageStatus;
  failure_reason: string | null;
  sent_at: string | null;
  delivered_at: string | null;
  call_id: string | null;
  enquiry_id: string | null;
  is_sample: boolean;
  created_at: string;
  whatsapp_templates: { name: string } | null;
}

/** Admins see all messages; staff see messages on calls/enquiries assigned to them (tenant layer). */
export async function listMessages(
  ws: Workspace,
  range: DateRange,
  f: { q?: string; status?: MessageStatus; direction?: "inbound" | "outbound"; page: number },
) {
  const t = await tenantDb(ws);
  const filter: Record<string, unknown> = { createdAt: { $gte: range.from, $lt: range.to }, ...searchAny(f.q, ["customerNumber", "customerName", "content"]) };
  if (f.status) filter.status = f.status;
  if (f.direction) filter.direction = f.direction;
  const [docs, total] = await Promise.all([
    t.find("whatsapp_messages", filter, { sort: { createdAt: -1 }, skip: (f.page - 1) * PAGE_SIZE, limit: PAGE_SIZE }),
    t.count("whatsapp_messages", filter),
  ]);
  const templates = await t.find("whatsapp_templates", { _id: { $in: docs.flatMap((d) => (d.templateId ? [d.templateId] : [])) } }, { projection: { name: 1 } });
  const names = new Map(templates.map((x) => [x._id.toHexString(), x.name]));
  const rows = docs.map((d) => ({
    ...toRow<Omit<MessageRow, "whatsapp_templates">>({ ...d, templateId: undefined }),
    whatsapp_templates: d.templateId && names.has(d.templateId.toHexString()) ? { name: names.get(d.templateId.toHexString())! } : null,
  }));
  return { rows, total };
}

export async function getDeliveryAnalytics(ws: Workspace, range: DateRange) {
  const t = await tenantDb(ws);
  const tz = await getOrgTimezone(ws);
  const [summary, daily] = await Promise.all([dashboardSummary(t, range.from, range.to, tz), dashboardDaily(t, range.from, range.to, tz)]);
  return { summary, daily };
}
