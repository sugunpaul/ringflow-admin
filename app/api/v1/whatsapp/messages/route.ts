import { apiOk, authorizeApi, dbErrorResponse, searchParamsObject } from "@/lib/api/route-auth";
import { PAGE_SIZE, enumParam, getOrgTimezone, pageParam, param, searchTerm } from "@/lib/data/common";
import { MESSAGE_STATUSES, listMessages } from "@/lib/data/whatsapp";
import { resolveRange } from "@/lib/dates";

/** WhatsApp message history for ?range= (default 30 days). Staff see messages for their calls and enquiries (tenant layer). */
export async function GET(request: Request) {
  const auth = await authorizeApi(["view_whatsapp", "manage_whatsapp"]);
  if (!auth.ok) return auth.response;
  const params = searchParamsObject(request.url);
  try {
    const tz = await getOrgTimezone(auth.ws);
    const range = resolveRange(params, tz, "30d");
    const page = pageParam(params);
    const { rows, total } = await listMessages(auth.ws, range, {
      q: searchTerm(param(params, "q")),
      status: enumParam(params, "status", MESSAGE_STATUSES),
      direction: enumParam(params, "direction", ["inbound", "outbound"] as const),
      page,
    });
    return apiOk({ data: rows, range: { from: range.fromYmd, to: range.toYmd, timezone: tz }, page, page_size: PAGE_SIZE, total });
  } catch (error) {
    return dbErrorResponse(error, "whatsapp messages");
  }
}
