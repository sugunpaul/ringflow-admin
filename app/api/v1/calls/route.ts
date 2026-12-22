import { apiOk, authorizeApi, dbErrorResponse, searchParamsObject } from "@/lib/api/route-auth";
import { listCalls } from "@/lib/data/calls";
import { CALL_STATUSES } from "@/lib/data/calls";
import { PAGE_SIZE, dateParam, enumParam, getOrgTimezone, pageParam, param, searchTerm } from "@/lib/data/common";

/** Calls the caller may see: everything for admins, assigned calls for staff (tenant layer). */
export async function GET(request: Request) {
  const auth = await authorizeApi(["view_calls", "manage_calls"]);
  if (!auth.ok) return auth.response;
  const { ws } = auth;
  const params = searchParamsObject(request.url);
  try {
    const tz = await getOrgTimezone(ws);
    const page = pageParam(params);
    const { rows, total } = await listCalls(ws, tz, {
      q: searchTerm(param(params, "q")),
      status: enumParam(params, "status", CALL_STATUSES),
      number: param(params, "number")?.slice(0, 32),
      from: dateParam(params, "from"),
      to: dateParam(params, "to"),
      page,
    });
    return apiOk({ data: rows, page, page_size: PAGE_SIZE, total });
  } catch (error) {
    return dbErrorResponse(error, "calls");
  }
}
