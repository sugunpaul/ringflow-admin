import { authorizeApi, dbErrorResponse, searchParamsObject } from "@/lib/api/route-auth";
import { enumParam, getOrgTimezone } from "@/lib/data/common";
import { REPORT_KINDS, getReport, reportCsv } from "@/lib/data/reports";
import { resolveRange } from "@/lib/dates";

/** CSV export of a report: ?kind=daily|staff|templates&range=… */
export async function GET(request: Request) {
  const auth = await authorizeApi("view_reports");
  if (!auth.ok) return auth.response;
  const { ws } = auth;
  const params = searchParamsObject(request.url);
  const kind = enumParam(params, "kind", REPORT_KINDS) ?? "daily";
  try {
    const tz = await getOrgTimezone(ws);
    const range = resolveRange(params, tz, "30d");
    const csv = reportCsv(await getReport(ws, range), kind);
    const file = `ringflow-${ws.org.slug}-${kind}-${range.fromYmd}-to-${range.toYmd}.csv`.replace(/[^\w.-]/g, "_");
    return new Response("\uFEFF" + csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${file}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return dbErrorResponse(error, "report export");
  }
}
