import { apiOk, authorizeApi, dbErrorResponse, searchParamsObject } from "@/lib/api/route-auth";
import { PAGE_SIZE, enumParam, pageParam, param, searchTerm } from "@/lib/data/common";
import { listEnquiries } from "@/lib/data/enquiries";
import { ENQUIRY_SOURCES, ENQUIRY_STATUSES } from "@/lib/validation/enquiry";

/** Enquiries the caller may see: everything for admins, assigned enquiries for staff (tenant layer). */
export async function GET(request: Request) {
  const auth = await authorizeApi(["view_enquiries", "manage_enquiries"]);
  if (!auth.ok) return auth.response;
  const params = searchParamsObject(request.url);
  try {
    const page = pageParam(params);
    const { rows, total } = await listEnquiries(auth.ws, {
      q: searchTerm(param(params, "q")),
      status: enumParam(params, "status", ENQUIRY_STATUSES),
      source: enumParam(params, "source", ENQUIRY_SOURCES),
      page,
    });
    return apiOk({ data: rows, page, page_size: PAGE_SIZE, total });
  } catch (error) {
    return dbErrorResponse(error, "enquiries");
  }
}
