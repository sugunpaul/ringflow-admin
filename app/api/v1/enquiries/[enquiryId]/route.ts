import { revalidatePath } from "next/cache";
import { z } from "zod";
import { apiError, apiOk, authorizeApi, dbErrorResponse } from "@/lib/api/route-auth";
import { getEnquiry } from "@/lib/data/enquiries";
import { oid, toId, toRow } from "@/lib/db/ids";
import { ENQUIRY_STATUSES } from "@/lib/validation/enquiry";
import { objectId } from "@/lib/validation/ids";

/**
 * Only these fields can change. `.strict()` rejects anything else, including
 * organization_id, created_by or is_sample.
 */
const patchSchema = z
  .object({
    status: z.enum(ENQUIRY_STATUSES),
    notes: z.string().trim().max(4000).nullable(),
    follow_up_date: z.iso.date().nullable(),
    assigned_to: objectId().nullable(),
  })
  .partial()
  .strict();

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // Non-browser clients; cookies still have to be valid.
  return origin === new URL(request.url).origin;
}

export async function GET(_request: Request, ctx: RouteContext<"/api/v1/enquiries/[enquiryId]">) {
  const auth = await authorizeApi(["view_enquiries", "manage_enquiries"]);
  if (!auth.ok) return auth.response;
  const id = objectId().safeParse((await ctx.params).enquiryId);
  if (!id.success) return apiError(404, "not_found", "Enquiry not found.");
  try {
    const enquiry = await getEnquiry(auth.ws, id.data);
    // Another organization's enquiry, or one not assigned to this staff member, is indistinguishable from a missing one.
    if (!enquiry) return apiError(404, "not_found", "Enquiry not found.");
    return apiOk({ data: enquiry });
  } catch (error) {
    return dbErrorResponse(error, "enquiry");
  }
}

export async function PATCH(request: Request, ctx: RouteContext<"/api/v1/enquiries/[enquiryId]">) {
  if (!sameOrigin(request)) return apiError(403, "forbidden", "Cross-site requests aren't allowed.");
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return apiError(400, "bad_request", "Send a JSON body.");
  }
  const auth = await authorizeApi("manage_enquiries");
  if (!auth.ok) return auth.response;
  const { ws, tdb } = auth;

  const id = objectId().safeParse((await ctx.params).enquiryId);
  if (!id.success) return apiError(404, "not_found", "Enquiry not found.");
  const body = await request.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(422, "invalid", "Some fields aren't valid.", { issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
  }
  const p = parsed.data;
  if (Object.keys(p).length === 0) return apiError(422, "invalid", "Nothing to update.");
  if ("assigned_to" in p && ws.member.role !== "client_admin") {
    return apiError(403, "forbidden", "Only Client Admins can reassign enquiries.");
  }

  const update: Record<string, unknown> = {};
  if (p.status !== undefined) update.status = p.status;
  if (p.notes !== undefined) update.notes = p.notes || null;
  if (p.follow_up_date !== undefined) update.followUpDate = p.follow_up_date;
  if (p.assigned_to !== undefined) update.assignedTo = oid(p.assigned_to);

  try {
    const doc = await tdb.updateOne("enquiries", { _id: toId(id.data) }, update);
    if (!doc) return apiError(404, "not_found", "Enquiry not found.");
    const row = toRow<Record<string, unknown>>(doc);
    revalidatePath("/app/enquiries");
    revalidatePath(`/app/enquiries/${id.data}`);
    return apiOk({
      data: { id: row.id, status: row.status, notes: row.notes, follow_up_date: row.follow_up_date, assigned_to: row.assigned_to, updated_at: row.updated_at },
    });
  } catch (error) {
    return dbErrorResponse(error, "patch enquiry");
  }
}
