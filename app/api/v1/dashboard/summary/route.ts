import { apiOk, authorizeApi, dbErrorResponse, searchParamsObject } from "@/lib/api/route-auth";
import { getOrgTimezone } from "@/lib/data/common";
import { dashboardSummary } from "@/lib/data/metrics";
import { resolveRange } from "@/lib/dates";

/** Dashboard metrics for ?range=today|7d|30d|month|custom (&from=&to= as YYYY-MM-DD). Staff get their own records' figures. */
export async function GET(request: Request) {
  const auth = await authorizeApi();
  if (!auth.ok) return auth.response;
  const { ws, tdb } = auth;
  try {
    const tz = await getOrgTimezone(ws);
    const range = resolveRange(searchParamsObject(request.url), tz, "30d");
    const summary = await dashboardSummary(tdb, range.from, range.to, tz);
    return apiOk({ organization_id: ws.org.id, range: { key: range.key, from: range.fromYmd, to: range.toYmd, timezone: tz }, summary });
  } catch (error) {
    return dbErrorResponse(error, "dashboard summary");
  }
}
