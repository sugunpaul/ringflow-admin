import "server-only";

import { can } from "@/lib/auth/permissions";
import { tenantDb, type Workspace } from "@/lib/auth/workspace";
import { toRow } from "@/lib/db/ids";
import type { TenantDb } from "@/lib/db/tenant";
import { dashboardDaily, dashboardSummary } from "@/lib/data/metrics";
import { getOrgTimezone } from "@/lib/data/common";
import type { DateRange } from "@/lib/dates";

export type DashboardSummary = Awaited<ReturnType<typeof dashboardSummary>>;
export type DailyRow = Awaited<ReturnType<typeof dashboardDaily>>[number];

export interface IntegrationHealth {
  name: string;
  kind: "Call provider" | "WhatsApp provider";
  status: string;
  health: string;
  isDemo: boolean;
}

export interface SubscriptionSnapshot {
  planName: string;
  status: string;
  periodEnd: string;
  callMinutesAllowance: number;
  whatsappAllowance: number;
  teamLimit: number;
  callMinutesUsed: number;
  whatsappUsed: number;
  teamMembers: number;
  isSample: boolean;
}

/** Admins get organization-wide figures, staff figures for records assigned to them (tenant layer). */
export async function getDashboard(ws: Workspace, range: DateRange) {
  const t = await tenantDb(ws);
  const tz = await getOrgTimezone(ws);
  const [summary, daily, calls, enquiries, messages, integrations, subscription] = await Promise.all([
    dashboardSummary(t, range.from, range.to, tz),
    dashboardDaily(t, range.from, range.to, tz),
    can(ws.member, "view_calls") ? t.find("calls", {}, { sort: { startedAt: -1 }, limit: 6 }) : Promise.resolve([]),
    can(ws.member, "view_enquiries") ? t.find("enquiries", {}, { sort: { createdAt: -1 }, limit: 6 }) : Promise.resolve([]),
    can(ws.member, "view_whatsapp") ? t.find("whatsapp_messages", {}, { sort: { createdAt: -1 }, limit: 6 }) : Promise.resolve([]),
    can(ws.member, "manage_integrations") ? getIntegrationHealth(t) : Promise.resolve(null),
    can(ws.member, "manage_billing") ? getSubscriptionSnapshot(ws) : Promise.resolve(null),
  ]);
  return {
    summary,
    daily,
    recentCalls: calls.map((c) =>
      toRow<{ id: string; caller_number: string; caller_name: string | null; status: string; started_at: string; duration_seconds: number; is_sample: boolean }>(c),
    ),
    recentEnquiries: enquiries.map((e) =>
      toRow<{ id: string; customer_name: string; source: string; status: string; created_at: string; follow_up_date: string | null; is_sample: boolean }>(e),
    ),
    recentMessages: messages.map((m) =>
      toRow<{ id: string; customer_number: string; customer_name: string | null; content: string; status: string; direction: string; created_at: string; is_sample: boolean }>(m),
    ),
    integrations,
    subscription,
  };
}

async function getIntegrationHealth(t: TenantDb): Promise<IntegrationHealth[]> {
  const [call, wa] = await Promise.all([t.find("call_provider_accounts"), t.find("whatsapp_provider_accounts")]);
  return [
    ...call.map((r) => ({ name: r.displayName, kind: "Call provider" as const, status: r.status, health: r.health, isDemo: r.isDemo })),
    ...wa.map((r) => ({ name: r.displayName, kind: "WhatsApp provider" as const, status: r.status, health: r.health, isDemo: r.isDemo })),
  ];
}

/** Plan, allowances and usage this period (manage_billing). */
export async function getSubscriptionSnapshot(ws: Workspace): Promise<SubscriptionSnapshot | null> {
  const t = await tenantDb(ws);
  const sub = await t.findOne("subscriptions");
  if (!sub) return null;
  const [usage, members] = await Promise.all([
    t.aggregate<{ _id: string; total: number }>("usage_records", [
      { $match: { recordedFor: { $gte: sub.currentPeriodStart, $lt: sub.currentPeriodEnd } } },
      { $group: { _id: "$metric", total: { $sum: "$quantity" } } },
    ]),
    t.count("organization_members", { status: { $in: ["active", "invited"] } }),
  ]);
  const used = (metric: string) => usage.find((u) => u._id === metric)?.total ?? 0;
  return {
    planName: sub.planName,
    status: sub.status,
    periodEnd: sub.currentPeriodEnd,
    callMinutesAllowance: sub.callMinutesAllowance,
    whatsappAllowance: sub.whatsappMessageAllowance,
    teamLimit: sub.teamMemberLimit,
    callMinutesUsed: used("call_minutes"),
    whatsappUsed: used("whatsapp_messages"),
    teamMembers: members,
    isSample: sub.isSample,
  };
}
