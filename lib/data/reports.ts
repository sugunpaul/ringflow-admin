import "server-only";

import { tenantDb, type Workspace } from "@/lib/auth/workspace";
import { getMemberDirectory, getOrgTimezone } from "@/lib/data/common";
import { reportOverview } from "@/lib/data/metrics";
import type { DateRange } from "@/lib/dates";

export interface ReportOverview {
  calls: {
    total: number;
    by_status: Record<string, number>;
    answer_rate: number;
    avg_duration_seconds: number;
    total_minutes: number;
    duration_buckets: { label: string; count: number }[];
    by_hour: { hour: number; count: number }[];
  };
  daily: {
    day: string;
    calls: number;
    answered: number;
    missed: number;
    minutes: number;
    enquiries: number;
    messages_sent: number;
    messages_delivered: number;
    messages_failed: number;
  }[];
  enquiries: {
    total: number;
    by_status: Record<string, number>;
    by_source: Record<string, number>;
    conversion_rate: number;
    overdue_follow_ups: number;
  };
  whatsapp: {
    total: number;
    by_status: Record<string, number>;
    delivery_rate: number;
    by_template: { template: string; sent: number; delivered: number; failed: number }[];
  };
  consent: { granted: number; declined: number };
  staff: {
    user_id: string;
    name: string;
    role: string;
    status: string;
    last_active_at: string | null;
    calls_assigned: number;
    enquiries_assigned: number;
    enquiries_converted: number;
    actions: number;
  }[];
}

/**
 * Organization-wide report for the open organization. The tenant layer grants
 * organization-wide reads only with view_reports (TenantAccessError otherwise),
 * and the organization always comes from the caller's own membership.
 */
export async function getReport(ws: Workspace, range: DateRange): Promise<ReportOverview> {
  const [t, tz, directory] = await Promise.all([tenantDb(ws), getOrgTimezone(ws), getMemberDirectory(ws)]);
  const names = new Map([...directory].map(([id, m]) => [id, m.name]));
  return reportOverview(t, range.from, range.to, tz, names);
}

const csvCell = (v: unknown): string => {
  let s = v === null || v === undefined ? "" : String(v);
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const toCsv = (rows: (string | number | null)[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

export const REPORT_KINDS = ["daily", "staff", "templates"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export function reportCsv(report: ReportOverview, kind: ReportKind): string {
  if (kind === "staff") {
    return toCsv([
      ["Name", "Role", "Status", "Last active", "Calls assigned", "Enquiries assigned", "Enquiries converted", "Actions"],
      ...report.staff.map((s) => [s.name, s.role, s.status, s.last_active_at, s.calls_assigned, s.enquiries_assigned, s.enquiries_converted, s.actions]),
    ]);
  }
  if (kind === "templates") {
    return toCsv([
      ["Template", "Sent", "Delivered", "Failed"],
      ...report.whatsapp.by_template.map((t) => [t.template, t.sent, t.delivered, t.failed]),
    ]);
  }
  return toCsv([
    ["Date", "Calls", "Answered", "Missed", "Call minutes", "Enquiries", "WhatsApp sent", "WhatsApp delivered", "WhatsApp failed"],
    ...report.daily.map((d) => [d.day, d.calls, d.answered, d.missed, d.minutes, d.enquiries, d.messages_sent, d.messages_delivered, d.messages_failed]),
  ]);
}
