import "server-only";

import type { Document, ObjectId } from "mongodb";
import type { TenantDb } from "@/lib/db/tenant";
import { addDays, ymdInTz, zonedDayStart } from "@/lib/dates";

/**
 * Dashboard and report figures as MongoDB aggregations. Every pipeline runs
 * through the tenant layer, so it starts from the caller's readable documents:
 * admins get organization-wide figures and staff get figures for records
 * assigned to them. Reports use `orgWide("view_reports")`.
 */

const MAX_RANGE_MS = 400 * 24 * 60 * 60 * 1000;

export class InvalidRangeError extends Error {
  constructor() {
    super("Invalid date range");
    this.name = "InvalidRangeError";
  }
}

function checkRange(from: Date, to: Date) {
  if (!(to > from) || to.getTime() - from.getTime() > MAX_RANGE_MS) throw new InvalidRangeError();
}

const between = (field: string, from: Date, to: Date) => ({ [field]: { $gte: from, $lt: to } });
const dayOf = (field: string, tz: string) => ({ $dateToString: { format: "%Y-%m-%d", date: `$${field}`, timezone: tz } });

/** Counts per value of `key`. */
async function countBy(t: TenantDb, entity: Parameters<TenantDb["aggregate"]>[0], match: Document, key: string): Promise<Record<string, number>> {
  const rows = await t.aggregate<{ _id: string; n: number }>(entity, [{ $match: match }, { $group: { _id: `$${key}`, n: { $sum: 1 } } }]);
  return Object.fromEntries(rows.map((r) => [String(r._id), r.n]));
}

/** Every calendar day in the range, in the organization's timezone. */
function daysIn(from: Date, to: Date, tz: string): string[] {
  const first = ymdInTz(from, tz);
  const last = ymdInTz(new Date(to.getTime() - 1), tz);
  const out: string[] = [];
  for (let d = first; d <= last && out.length < 401; d = addDays(d, 1)) out.push(d);
  return out;
}

const sum = (rec: Record<string, number>, keys: string[]) => keys.reduce((s, k) => s + (rec[k] ?? 0), 0);

export async function dashboardSummary(t: TenantDb, from: Date, to: Date, tz: string) {
  checkRange(from, to);
  const todayStart = zonedDayStart(ymdInTz(new Date(), tz), tz);
  const [calls, callsToday, consentGranted, messages, enquiries] = await Promise.all([
    countBy(t, "calls", between("startedAt", from, to), "status"),
    t.count("calls", { startedAt: { $gte: todayStart } }),
    t.count("consent_records", { status: "granted", ...between("capturedAt", from, to) }),
    countBy(t, "whatsapp_messages", { direction: "outbound", ...between("createdAt", from, to) }, "status"),
    countBy(t, "enquiries", between("createdAt", from, to), "status"),
  ]);
  const total = (r: Record<string, number>) => Object.values(r).reduce((s, n) => s + n, 0);
  return {
    total_calls: total(calls),
    answered_calls: calls.answered ?? 0,
    missed_calls: calls.missed ?? 0,
    busy_calls: calls.busy ?? 0,
    failed_calls: calls.failed ?? 0,
    in_progress_calls: calls.in_progress ?? 0,
    calls_today: callsToday,
    consent_granted: consentGranted,
    messages_total: total(messages),
    messages_sent: sum(messages, ["sent", "delivered"]),
    messages_delivered: messages.delivered ?? 0,
    messages_failed: messages.failed ?? 0,
    messages_pending: messages.pending ?? 0,
    enquiries_total: total(enquiries),
    enquiries_open: sum(enquiries, ["new", "contacted", "in_progress"]),
    enquiries_converted: enquiries.converted ?? 0,
  };
}

interface DayCounts {
  calls: number;
  answered: number;
  missed: number;
  other_unanswered: number;
  minutes: number;
  messages_sent: number;
  messages_delivered: number;
  messages_failed: number;
  enquiries: number;
}

async function dailyCounts(t: TenantDb, from: Date, to: Date, tz: string): Promise<Array<{ day: string } & DayCounts>> {
  const [calls, messages, enquiries] = await Promise.all([
    t.aggregate<{ _id: string; calls: number; answered: number; missed: number; other: number; seconds: number }>("calls", [
      { $match: between("startedAt", from, to) },
      {
        $group: {
          _id: dayOf("startedAt", tz),
          calls: { $sum: 1 },
          answered: { $sum: { $cond: [{ $eq: ["$status", "answered"] }, 1, 0] } },
          missed: { $sum: { $cond: [{ $eq: ["$status", "missed"] }, 1, 0] } },
          other: { $sum: { $cond: [{ $in: ["$status", ["busy", "failed"]] }, 1, 0] } },
          seconds: { $sum: "$durationSeconds" },
        },
      },
    ]),
    t.aggregate<{ _id: string; sent: number; delivered: number; failed: number }>("whatsapp_messages", [
      { $match: { direction: "outbound", ...between("createdAt", from, to) } },
      {
        $group: {
          _id: dayOf("createdAt", tz),
          sent: { $sum: { $cond: [{ $in: ["$status", ["sent", "delivered"]] }, 1, 0] } },
          delivered: { $sum: { $cond: [{ $eq: ["$status", "delivered"] }, 1, 0] } },
          failed: { $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] } },
        },
      },
    ]),
    t.aggregate<{ _id: string; n: number }>("enquiries", [{ $match: between("createdAt", from, to) }, { $group: { _id: dayOf("createdAt", tz), n: { $sum: 1 } } }]),
  ]);
  const c = new Map(calls.map((r) => [r._id, r]));
  const m = new Map(messages.map((r) => [r._id, r]));
  const e = new Map(enquiries.map((r) => [r._id, r.n]));
  return daysIn(from, to, tz).map((day) => ({
    day,
    calls: c.get(day)?.calls ?? 0,
    answered: c.get(day)?.answered ?? 0,
    missed: c.get(day)?.missed ?? 0,
    other_unanswered: c.get(day)?.other ?? 0,
    minutes: Math.round(((c.get(day)?.seconds ?? 0) / 60) * 10) / 10,
    messages_sent: m.get(day)?.sent ?? 0,
    messages_delivered: m.get(day)?.delivered ?? 0,
    messages_failed: m.get(day)?.failed ?? 0,
    enquiries: e.get(day) ?? 0,
  }));
}

export async function dashboardDaily(t: TenantDb, from: Date, to: Date, tz: string) {
  checkRange(from, to);
  return (await dailyCounts(t, from, to, tz)).map(({ minutes: _minutes, ...rest }) => rest);
}

const pct = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((1000 * part) / whole) / 10);

/** Organization-wide report. Throws TenantAccessError without view_reports. */
export async function reportOverview(tenant: TenantDb, from: Date, to: Date, tz: string, memberNames: Map<string, string>) {
  const t = tenant.orgWide("view_reports");
  checkRange(from, to);
  const today = ymdInTz(new Date(), tz);
  const inCalls = between("startedAt", from, to);
  const inEnq = between("createdAt", from, to);
  const outMsgs = { direction: "outbound", ...between("createdAt", from, to) };

  const [byStatus, answeredStats, buckets, byHour, daily, enqStatus, enqSource, overdue, msgStatus, byTemplate, granted, declined, members, callsBy, enqBy, convBy, actionsBy] =
    await Promise.all([
      countBy(t, "calls", inCalls, "status"),
      t.aggregate<{ avg: number; total: number }>("calls", [{ $match: inCalls }, { $group: { _id: null, avg: { $avg: { $cond: [{ $eq: ["$status", "answered"] }, "$durationSeconds", null] } }, total: { $sum: "$durationSeconds" } } }]),
      t.aggregate<{ _id: number; n: number }>("calls", [
        { $match: { ...inCalls, status: "answered" } },
        { $bucket: { groupBy: "$durationSeconds", boundaries: [0, 60, 180, 300, 600], default: 600, output: { n: { $sum: 1 } } } },
      ]),
      t.aggregate<{ _id: number; n: number }>("calls", [{ $match: inCalls }, { $group: { _id: { $hour: { date: "$startedAt", timezone: tz } }, n: { $sum: 1 } } }]),
      dailyCounts(t, from, to, tz),
      countBy(t, "enquiries", inEnq, "status"),
      countBy(t, "enquiries", inEnq, "source"),
      t.count("enquiries", { followUpDate: { $lt: today }, status: { $in: ["new", "contacted", "in_progress"] } }),
      countBy(t, "whatsapp_messages", outMsgs, "status"),
      t.aggregate<{ _id: ObjectId | null; sent: number; delivered: number; failed: number }>("whatsapp_messages", [
        { $match: outMsgs },
        {
          $group: {
            _id: "$templateId",
            sent: { $sum: { $cond: [{ $in: ["$status", ["sent", "delivered"]] }, 1, 0] } },
            delivered: { $sum: { $cond: [{ $eq: ["$status", "delivered"] }, 1, 0] } },
            failed: { $sum: { $cond: [{ $eq: ["$status", "failed"] }, 1, 0] } },
          },
        },
        { $sort: { sent: -1 } },
      ]),
      t.count("consent_records", { status: "granted", ...between("capturedAt", from, to) }),
      t.count("consent_records", { status: "declined", ...between("capturedAt", from, to) }),
      t.find("organization_members", {}, { sort: { role: 1 } }),
      countBy(t, "calls", { ...inCalls, assignedTo: { $ne: null } }, "assignedTo"),
      countBy(t, "enquiries", { ...inEnq, assignedTo: { $ne: null } }, "assignedTo"),
      countBy(t, "enquiries", { ...inEnq, status: "converted", assignedTo: { $ne: null } }, "assignedTo"),
      countBy(t, "audit_logs", { createdAt: { $gte: from, $lt: to }, actorId: { $ne: null } }, "actorId"),
    ]);

  const templates = await t.find("whatsapp_templates", { _id: { $in: byTemplate.flatMap((r) => (r._id ? [r._id] : [])) } }, { projection: { name: 1 } });
  const tplName = new Map(templates.map((x) => [x._id.toHexString(), x.name]));
  const callTotal = Object.values(byStatus).reduce((s, n) => s + n, 0);
  const enqTotal = Object.values(enqStatus).reduce((s, n) => s + n, 0);
  const msgTotal = Object.values(msgStatus).reduce((s, n) => s + n, 0);
  const bucket = new Map(buckets.map((b) => [b._id, b.n]));
  const hour = new Map(byHour.map((h) => [h._id, h.n]));

  return {
    calls: {
      total: callTotal,
      by_status: byStatus,
      answer_rate: pct(byStatus.answered ?? 0, callTotal),
      avg_duration_seconds: Math.round(answeredStats[0]?.avg ?? 0),
      total_minutes: Math.round(((answeredStats[0]?.total ?? 0) / 60) * 10) / 10,
      duration_buckets: [
        { label: "Under 1 min", count: bucket.get(0) ?? 0 },
        { label: "1–3 min", count: bucket.get(60) ?? 0 },
        { label: "3–5 min", count: bucket.get(180) ?? 0 },
        { label: "5–10 min", count: bucket.get(300) ?? 0 },
        { label: "10 min +", count: bucket.get(600) ?? 0 },
      ],
      by_hour: Array.from({ length: 24 }, (_, h) => ({ hour: h, count: hour.get(h) ?? 0 })),
    },
    daily: daily.map(({ other_unanswered: _o, ...d }) => d),
    enquiries: {
      total: enqTotal,
      by_status: enqStatus,
      by_source: enqSource,
      conversion_rate: pct(enqStatus.converted ?? 0, enqTotal),
      overdue_follow_ups: overdue,
    },
    whatsapp: {
      total: msgTotal,
      by_status: msgStatus,
      delivery_rate: pct(msgStatus.delivered ?? 0, msgTotal - (msgStatus.pending ?? 0)),
      by_template: byTemplate.map((r) => ({
        template: (r._id && tplName.get(r._id.toHexString())) || "No template",
        sent: r.sent,
        delivered: r.delivered,
        failed: r.failed,
      })),
    },
    consent: { granted, declined },
    staff: members.map((mb) => {
      const id = mb.userId.toHexString();
      return {
        user_id: id,
        name: memberNames.get(id) ?? "Team member",
        role: mb.role,
        status: mb.status,
        last_active_at: mb.lastActiveAt?.toISOString() ?? null,
        calls_assigned: callsBy[id] ?? 0,
        enquiries_assigned: enqBy[id] ?? 0,
        enquiries_converted: convBy[id] ?? 0,
        actions: actionsBy[id] ?? 0,
      };
    }),
  };
}
