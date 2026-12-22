/**
 * Multi-tenant security tests.
 *
 *   npm run test:tenancy
 *
 * Starts a throwaway MongoDB (mongodb-memory-server), creates both demo
 * organizations with the real sample-data generator, and attacks the tenant
 * layer (lib/db/tenant.ts) the way a signed-in user of one organization could:
 * every query, update, insert and delete the app can make goes through it.
 * Users are resolved from their own active membership exactly as the app's
 * session code does; nothing here bypasses the layer except the "superuser"
 * checks that read the raw collections to verify outcomes.
 */
import { ObjectId, type Db } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";
import { DEMO_ORGANIZATIONS } from "./demo/organizations";

type Result = { group: string; name: string; ok: boolean; detail?: string };
const results: Result[] = [];
let currentGroup = "";
const started = Date.now();

const group = (name: string) => {
  currentGroup = name;
};
async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ group: currentGroup, name, ok: true });
  } catch (error) {
    results.push({ group: currentGroup, name, ok: false, detail: error instanceof Error ? error.message : String(error) });
  }
}
function first<T>(list: T[]): T {
  const v = list[0];
  if (v === undefined) throw new Error("expected at least one document");
  return v;
}
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
/** The operation must be refused with an error whose message matches. */
async function refused(fn: () => Promise<unknown>, pattern: RegExp = /./) {
  try {
    await fn();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    assert(pattern.test(message), `refused, but with an unexpected error: ${message}`);
    return;
  }
  throw new Error("was allowed");
}

async function main() {
  const mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.MONGODB_DB = "ringflow_tenancy_test";

  // After the env is set: these modules read MONGODB_URI when first used.
  const { getDb, closeDb, usersCol } = await import("@/lib/db/mongodb");
  const { createSampleOrganization, deleteSampleOrganization } = await import("@/lib/db/sample-data");
  const { tenantForMember } = await import("@/lib/db/tenant");
  const { TENANT_COLLECTIONS } = await import("@/lib/db/schema");
  const { acceptInvitations } = await import("@/lib/auth/account");
  const { dashboardSummary, reportOverview } = await import("@/lib/data/metrics");
  const { hashPassword } = await import("@/lib/auth/crypto");

  const db: Db = await getDb();
  const ENTITIES = Object.keys(TENANT_COLLECTIONS) as (keyof typeof TENANT_COLLECTIONS)[];
  const raw = (name: string) => db.collection(name);

  // --- Fixtures: the two demo organizations ------------------------------------------
  const U: Record<string, ObjectId> = {};
  const ORG: Record<string, ObjectId> = {};
  const passwordHash = await hashPassword("Test-password-123");
  for (const org of DEMO_ORGANIZATIONS) {
    const members = [];
    for (const u of org.users) {
      const _id = new ObjectId();
      await usersCol(db).insertOne({ _id, email: u.email, passwordHash, fullName: u.fullName, businessName: org.name, emailVerifiedAt: new Date(), createdAt: new Date(), updatedAt: new Date() });
      U[u.key] = _id;
      members.push({ userId: _id, fullName: u.fullName, jobTitle: u.jobTitle, role: u.role, permissions: u.permissions });
    }
    ORG[org.slug] = await createSampleOrganization(db, { ...org, members });
  }
  const id = (map: Record<string, ObjectId>, key: string) => {
    const v = map[key];
    if (!v) throw new Error(`fixture ${key} missing`);
    return v;
  };
  const SUN = id(ORG, "sunrise-hotel");
  const GV = id(ORG, "green-valley-resorts");
  const sunAdmin = id(U, "sunrise_admin");
  const sunDesk = id(U, "sunrise_frontdesk"); // view_calls, view/manage_enquiries, view_whatsapp
  const sunRes = id(U, "sunrise_reservations"); // + manage_calls, manage_whatsapp, view_reports, manage_team
  const gvAdmin = id(U, "greenvalley_admin");
  const gvGuest = id(U, "greenvalley_guestservices");
  const gvEvents = id(U, "greenvalley_events"); // enquiries only

  /** Signs in as a user in an organization: their own active membership, or null. */
  const as = (userId: ObjectId, orgId: ObjectId) => tenantForMember(db, userId, orgId);
  const must = async (userId: ObjectId, orgId: ObjectId) => {
    const t = await as(userId, orgId);
    assert(t, "no active membership");
    return t;
  };

  const gvCall = (await raw("calls").findOne({ organizationId: GV }))!._id as ObjectId;
  const gvEnquiry = (await raw("enquiries").findOne({ organizationId: GV }))!._id as ObjectId;
  const gvWorkflow = (await raw("call_workflows").findOne({ organizationId: GV }))!._id as ObjectId;
  const sunEnquiryDesk = (await raw("enquiries").findOne({ organizationId: SUN, assignedTo: sunDesk }))!._id as ObjectId;
  const sunEnquiryOther = (await raw("enquiries").findOne({ organizationId: SUN, assignedTo: { $ne: sunDesk } }))!._id as ObjectId;
  const totals = {
    sunCalls: await raw("calls").countDocuments({ organizationId: SUN }),
    deskCalls: await raw("calls").countDocuments({ organizationId: SUN, assignedTo: sunDesk }),
  };
  const wide = { from: new Date(Date.now() - 120 * 86_400_000), to: new Date(Date.now() + 86_400_000) };

  // -------------------------------------------------------------------------
  group("1–2. Demo organizations and accounts");
  for (const [slug, admin] of [["sunrise-hotel", sunAdmin], ["green-valley-resorts", gvAdmin]] as const) {
    await test(`${slug}: admin has an active client_admin membership`, async () => {
      const m = await raw("organization_members").findOne({ userId: admin, organizationId: ORG[slug] });
      assert(m?.role === "client_admin" && m.status === "active", `got ${m?.role}/${m?.status}`);
    });
  }
  await test("each organization has its own staff, settings, numbers, workflows and records", async () => {
    for (const org of [SUN, GV]) {
      for (const c of ["organization_settings", "phone_numbers", "call_workflows", "calls", "enquiries", "whatsapp_messages", "invoices", "support_tickets"]) {
        assert((await raw(c).countDocuments({ organizationId: org })) > 0, `${c} empty for ${org}`);
      }
      assert((await raw("organization_members").countDocuments({ organizationId: org, role: "client_staff" })) >= 2, "missing staff");
    }
  });
  await test("all sample records are labelled isSample", async () => {
    for (const c of ["calls", "enquiries", "whatsapp_messages", "whatsapp_templates", "call_workflows", "phone_numbers", "invoices", "payments", "support_tickets", "subscriptions"]) {
      assert((await raw(c).countDocuments({ isSample: { $ne: true } })) === 0, `${c} has unlabelled documents`);
    }
    assert((await raw("organizations").countDocuments({ isSample: { $ne: true } })) === 0, "unlabelled organization");
  });
  await test("demo integrations are DEMO ONLY / NOT CONNECTED, never live", async () => {
    const live =
      (await raw("call_provider_accounts").countDocuments({ $or: [{ status: "live" }, { isDemo: { $ne: true } }] })) +
      (await raw("whatsapp_provider_accounts").countDocuments({ $or: [{ status: "live" }, { isDemo: { $ne: true } }] })) +
      (await raw("phone_numbers").countDocuments({ status: "live" }));
    assert(live === 0, `${live} live/non-demo integrations`);
    // Even a direct database write can't make a demo account live (collection validator).
    await refused(async () => raw("call_provider_accounts").updateOne({ organizationId: SUN }, { $set: { status: "live" } }), /validation/i);
    await refused(async () => raw("phone_numbers").updateOne({ organizationId: SUN }, { $set: { status: "live" } }), /validation/i);
  });
  await test("every tenant collection requires organizationId (validator)", async () => {
    for (const c of ["calls", "enquiries", "whatsapp_messages", "organization_members", "audit_logs", "invoices"]) {
      await refused(async () => raw(c).insertOne({ probe: true }), /validation/i);
    }
  });

  // -------------------------------------------------------------------------
  group("3, 12. Each organization sees only its own data (every tenant collection)");
  for (const [label, user, own, other] of [
    ["Sunrise admin", sunAdmin, SUN, GV],
    ["Green Valley admin", gvAdmin, GV, SUN],
    ["Sunrise staff", sunDesk, SUN, GV],
    ["Green Valley staff", gvEvents, GV, SUN],
  ] as const) {
    await test(`${label}: zero documents from the other organization in ${ENTITIES.length} collections`, async () => {
      const t = await must(user, own);
      const leaks: string[] = [];
      for (const e of ENTITIES) {
        const docs = await t.find(e);
        const foreign = docs.filter((d) => !(d as { organizationId: ObjectId }).organizationId.equals(own)).length;
        if (foreign) leaks.push(`${e}=${foreign}`);
      }
      assert(leaks.length === 0, `leaked: ${leaks.join(", ")}`);
    });
    await test(`${label}: asking for the other organization's id in a filter returns nothing`, async () => {
      const t = await must(user, own);
      const leaks: string[] = [];
      for (const e of ENTITIES) {
        const n = (await t.count(e, { organizationId: other })) + (await t.find(e, { $or: [{ organizationId: other }, { organizationId: { $exists: true } }] })).filter((d) => !(d as { organizationId: ObjectId }).organizationId.equals(own)).length;
        if (n) leaks.push(`${e}=${n}`);
      }
      assert(leaks.length === 0, `leaked: ${leaks.join(", ")}`);
    });
    await test(`${label}: cannot list the other organization's members`, async () => {
      const t = await must(user, own);
      const otherIds = (await raw("organization_members").find({ organizationId: other }).toArray()).map((m) => m.userId as ObjectId);
      const seen = await t.count("organization_members", { userId: { $in: otherIds } });
      assert(otherIds.length > 0 && seen === 0, `saw ${seen} members`);
    });
  }
  await test("admins see all of their own organization's records", async () => {
    const t = await must(sunAdmin, SUN);
    for (const e of ENTITIES) {
      assert((await t.count(e)) > 0, `admin sees no ${e}`);
    }
    assert((await t.count("calls")) === totals.sunCalls, "admin does not see every call");
  });
  await test("a user with no membership in an organization gets no access to it", async () => {
    assert((await as(sunAdmin, GV)) === null, "Sunrise admin resolved into Green Valley");
    assert((await as(new ObjectId(), SUN)) === null, "unknown user resolved");
  });

  // -------------------------------------------------------------------------
  group("4–6. Cross-tenant access attempts are blocked");
  await test("read another organization's call by id", async () => {
    const t = await must(sunAdmin, SUN);
    assert((await t.findOne("calls", { _id: gvCall })) === null, "call visible");
    assert((await t.count("call_events", { callId: gvCall })) === 0, "events visible");
  });
  await test("update another organization's enquiry", async () => {
    const t = await must(sunAdmin, SUN);
    const before = (await raw("enquiries").findOne({ _id: gvEnquiry }))!.updatedAt as Date;
    assert((await t.updateOne("enquiries", { _id: gvEnquiry }, { status: "closed", notes: "pwned" })) === null, "updated");
    const after = await raw("enquiries").findOne({ _id: gvEnquiry });
    assert(after?.notes !== "pwned" && (after?.updatedAt as Date).getTime() === before.getTime(), "document changed");
  });
  await test("delete another organization's workflow", async () => {
    const t = await must(sunAdmin, SUN);
    assert((await t.deleteOne("call_workflows", { _id: gvWorkflow })) === false, "deleted");
    assert((await raw("call_workflows").countDocuments({ _id: gvWorkflow })) === 1, "workflow gone");
  });
  await test("rename another organization", async () => {
    const t = await must(sunAdmin, SUN);
    await t.renameOrganization("Sunrise Hotel (renamed)");
    assert((await raw("organizations").findOne({ _id: GV }))?.name === "Green Valley Resorts", "other organization renamed");
    await t.renameOrganization("Sunrise Hotel");
  });
  await test("insert an enquiry with a forged organizationId", async () => {
    const t = await must(sunAdmin, SUN);
    await refused(async () => t.insert("enquiries", { organizationId: GV, customerName: "Forged", source: "other", status: "new" }), /can't be changed/);
    assert((await raw("enquiries").countDocuments({ customerName: "Forged" })) === 0, "forged enquiry stored");
  });
  await test("link own enquiry to another organization's call", async () => {
    const t = await must(sunAdmin, SUN);
    await refused(async () => t.insert("enquiries", { callId: gvCall, customerName: "Probe", source: "other", status: "new" }), /wasn't found in your organization/);
  });
  await test("assign own enquiry to another organization's user", async () => {
    const t = await must(sunAdmin, SUN);
    await refused(async () => t.updateOne("enquiries", { _id: sunEnquiryOther }, { assignedTo: gvAdmin }), /isn't a member/);
  });
  await test("move a record to another organization (organizationId is never writable)", async () => {
    const t = await must(sunAdmin, SUN);
    await refused(async () => t.updateOne("enquiries", { _id: sunEnquiryOther }, { organizationId: GV }), /can't be changed/);
    await refused(async () => t.updateOne("calls", { _id: { $exists: true } }, { organizationId: GV }), /can't be changed/);
  });
  await test("add yourself to another organization", async () => {
    const t = await must(sunAdmin, SUN);
    await refused(async () => t.insert("organization_members", { userId: sunAdmin, role: "client_admin", status: "active", permissions: [] }));
    await refused(async () => t.insert("organization_members", { organizationId: GV, userId: gvGuest, role: "client_admin", status: "active", permissions: [] }), /can't be changed/);
    assert((await raw("organization_members").countDocuments({ organizationId: GV, userId: sunAdmin })) === 0, "joined");
  });
  await test("dashboard metrics only count the open organization", async () => {
    const sun = await must(sunAdmin, SUN);
    const s = await dashboardSummary(sun, wide.from, wide.to, "Europe/London");
    assert(s.total_calls === totals.sunCalls, `got ${s.total_calls}, expected ${totals.sunCalls}`);
  });
  await test("aggregations cannot join or write other collections", async () => {
    const t = await must(sunAdmin, SUN);
    await refused(async () => t.aggregate("calls", [{ $lookup: { from: "calls", pipeline: [], as: "all" } }]), /not allowed/);
    await refused(async () => t.aggregate("calls", [{ $unionWith: { coll: "enquiries" } }]), /not allowed/);
    await refused(async () => t.aggregate("calls", [{ $out: "stolen" }]), /not allowed/);
    await refused(async () => t.aggregate("calls", [{ $merge: { into: "stolen" } }]), /not allowed/);
    await refused(async () => t.aggregate("calls", [{ $facet: { x: [{ $lookup: { from: "enquiries", pipeline: [], as: "e" } }] } }]), /not allowed/);
    await refused(async () => t.aggregate("calls", [{ $match: { $expr: { $eq: ["$organizationId", "$organizationId"] } } }, { $documents: [{ organizationId: GV }] } as never]), /not allowed/);
    assert((await raw("stolen").countDocuments()) === 0, "pipeline wrote a collection");
  });
  await test("reports for staff without view_reports are refused", async () => {
    const t = await must(sunDesk, SUN);
    await refused(async () => reportOverview(t, wide.from, wide.to, "Europe/London", new Map()), /permission/);
  });
  await test("provider secrets are unreachable through the tenant layer", async () => {
    const t = await must(sunAdmin, SUN);
    await refused(async () => t.find("integration_credentials" as never));
    const providers = [...(await t.find("call_provider_accounts")), ...(await t.find("whatsapp_provider_accounts"))];
    const secretish = providers.flatMap((p) => Object.keys(p)).filter((k) => /secret|token|password|apikey|auth/i.test(k));
    assert(secretish.length === 0, `secret-like fields: ${secretish.join(", ")}`);
  });
  await test("system collections can't be reached as tenant entities", async () => {
    const t = await must(sunAdmin, SUN);
    for (const name of ["users", "organizations", "workspace_sessions", "workspace_auth_tokens", "counters"]) {
      await refused(async () => t.find(name as never));
    }
  });

  // -------------------------------------------------------------------------
  group("7. Staff permissions");
  await test("staff see only calls assigned to them", async () => {
    const t = await must(sunDesk, SUN);
    const visible = await t.find("calls");
    assert(visible.length === totals.deskCalls && visible.length > 0, `visible=${visible.length} expected=${totals.deskCalls}`);
    assert(visible.every((c) => c.assignedTo?.equals(sunDesk)), "saw others' calls");
  });
  await test("staff see only enquiries assigned to them", async () => {
    const t = await must(sunDesk, SUN);
    const visible = await t.find("enquiries");
    assert(visible.length > 0 && visible.every((e) => e.assignedTo?.equals(sunDesk)), "saw others' enquiries");
  });
  await test("staff see only WhatsApp messages linked to their calls/enquiries", async () => {
    const t = await must(sunDesk, SUN);
    const calls = new Set((await t.find("calls")).map((c) => c._id.toHexString()));
    const enquiries = new Set((await t.find("enquiries")).map((e) => e._id.toHexString()));
    const bad = (await t.find("whatsapp_messages")).filter((m) => !(m.callId && calls.has(m.callId.toHexString())) && !(m.enquiryId && enquiries.has(m.enquiryId.toHexString())));
    assert(bad.length === 0, `${bad.length} unrelated messages`);
  });
  await test("staff without view_calls see no calls", async () => {
    const t = await must(gvEvents, GV);
    assert((await t.count("calls")) === 0, "calls visible");
    assert((await t.count("call_events")) === 0, "call events visible");
    assert((await t.count("enquiries")) > 0, "enquiries hidden");
  });
  await test("staff dashboard metrics only count their own records", async () => {
    const t = await must(sunDesk, SUN);
    const s = await dashboardSummary(t, wide.from, wide.to, "Europe/London");
    assert(s.total_calls === totals.deskCalls, `got ${s.total_calls}, expected ${totals.deskCalls}`);
  });
  await test("staff update an enquiry assigned to them", async () => {
    const t = await must(sunDesk, SUN);
    const doc = await t.updateOne("enquiries", { _id: sunEnquiryDesk }, { status: "contacted", notes: "Called back" });
    assert(doc?.status === "contacted", "not updated");
  });
  await test("staff cannot update an enquiry assigned to someone else", async () => {
    const t = await must(sunDesk, SUN);
    assert((await t.updateOne("enquiries", { _id: sunEnquiryOther }, { status: "closed" })) === null, "updated");
  });
  await test("staff cannot reassign their enquiry", async () => {
    const t = await must(sunDesk, SUN);
    await refused(async () => t.updateOne("enquiries", { _id: sunEnquiryDesk }, { assignedTo: sunAdmin }), /reassign/);
  });
  await test("staff-created enquiries are assigned to themselves", async () => {
    const t = await must(sunDesk, SUN);
    const id = await t.insert("enquiries", { customerName: "Walk-in guest", source: "walk_in", status: "new", assignedTo: sunAdmin });
    const doc = await raw("enquiries").findOne({ _id: id });
    assert(doc?.assignedTo?.equals(sunDesk) && doc.organizationId.equals(SUN), `assigned to ${doc?.assignedTo}`);
  });
  await test("staff without manage_calls cannot edit calls", async () => {
    const t = await must(sunDesk, SUN);
    const mine = first(await t.find("calls", {}, { limit: 1 }));
    await refused(async () => t.updateOne("calls", { _id: mine._id }, { notes: "x" }));
  });
  await test("staff with manage_calls can annotate their calls", async () => {
    const t = await must(sunRes, SUN);
    const mine = first(await t.find("calls", {}, { limit: 1 }));
    assert(mine, "staff has no calls");
    assert((await t.updateOne("calls", { _id: mine._id }, { notes: "VIP guest" }))?.notes === "VIP guest", "no update");
  });
  await test("reports require view_reports", async () => {
    const res = await must(sunRes, SUN);
    const r = await reportOverview(res, wide.from, wide.to, "Europe/London", new Map());
    assert(r.calls.total === totals.sunCalls, `report covers ${r.calls.total} calls, expected the organization's ${totals.sunCalls}`);
  });

  // -------------------------------------------------------------------------
  group("8. Staff cannot elevate privileges");
  const memberOf = async (userId: ObjectId, orgId: ObjectId) => (await raw("organization_members").findOne({ userId, organizationId: orgId }))!;
  await test("staff cannot grant themselves a permission", async () => {
    const t = await must(sunDesk, SUN);
    const me = await memberOf(sunDesk, SUN);
    await refused(async () => t.updateOne("organization_members", { _id: me._id }, { permissions: [...me.permissions, "manage_billing"] }));
    const t2 = await must(sunRes, SUN);
    const res = await memberOf(sunRes, SUN);
    await refused(async () => t2.updateOne("organization_members", { _id: res._id }, { permissions: [...res.permissions, "manage_billing"] }));
    assert(!(await memberOf(sunDesk, SUN)).permissions.includes("manage_billing"), "permission granted");
    assert(!(await memberOf(sunRes, SUN)).permissions.includes("manage_billing"), "permission granted");
  });
  await test("staff cannot make themselves client_admin", async () => {
    for (const user of [sunDesk, sunRes]) {
      const t = await must(user, SUN);
      const me = await memberOf(user, SUN);
      await refused(async () => t.updateOne("organization_members", { _id: me._id }, { role: "client_admin" }));
    }
    assert((await raw("organization_members").countDocuments({ userId: { $in: [sunDesk, sunRes] }, role: "client_admin" })) === 0, "escalated");
  });
  await test("staff without manage_team cannot change teammates", async () => {
    const t = await must(sunDesk, SUN);
    await refused(async () => t.updateOne("organization_members", { _id: (await memberOf(sunRes, SUN))._id }, { permissions: [] }));
  });
  await test("team-manager staff cannot grant sensitive permissions", async () => {
    const t = await must(sunRes, SUN);
    const desk = await memberOf(sunDesk, SUN);
    await refused(async () => t.updateOne("organization_members", { _id: desk._id }, { permissions: [...desk.permissions, "manage_billing"] }), /sensitive/);
  });
  await test("team-manager staff cannot promote anyone to client_admin", async () => {
    const t = await must(sunRes, SUN);
    await refused(async () => t.updateOne("organization_members", { _id: (await memberOf(sunDesk, SUN))._id }, { role: "client_admin" }), /client admins/);
  });
  await test("team-manager staff cannot deactivate a client admin", async () => {
    const t = await must(sunRes, SUN);
    await refused(async () => t.updateOne("organization_members", { _id: (await memberOf(sunAdmin, SUN))._id }, { status: "inactive" }), /client admins/);
  });
  await test("team-manager staff can grant a non-sensitive permission they hold", async () => {
    const t = await must(sunRes, SUN);
    const desk = await memberOf(sunDesk, SUN);
    const doc = await t.updateOne("organization_members", { _id: desk._id }, { permissions: [...desk.permissions, "view_reports"] });
    assert(doc?.permissions.includes("view_reports"), "not updated");
    await (await must(sunAdmin, SUN)).updateOne("organization_members", { _id: desk._id }, { permissions: desk.permissions });
  });
  await test("admins cannot change their own role (no self-demotion lockout)", async () => {
    const t = await must(sunAdmin, SUN);
    const me = await memberOf(sunAdmin, SUN);
    await refused(async () => t.updateOne("organization_members", { _id: me._id }, { role: "client_staff" }), /own/);
    assert((await memberOf(sunAdmin, SUN)).role === "client_admin", "demoted");
  });
  await test("membership changes are written to the audit log", async () => {
    const t = await must(sunAdmin, SUN);
    await t.updateOne("organization_members", { _id: (await memberOf(sunDesk, SUN))._id }, { jobTitle: "Senior Front Desk" });
    assert((await raw("audit_logs").countDocuments({ organizationId: SUN, action: "organization_members.update", actorId: sunAdmin })) > 0, "no audit entry");
  });
  await test("audit entries cannot be written, edited or deleted by users", async () => {
    const t = await must(sunAdmin, SUN);
    await refused(async () => t.insert("audit_logs", { action: "x", entityType: "x", summary: "forged" }));
    await refused(async () => t.updateOne("audit_logs", {}, { summary: "x" }));
    await refused(async () => t.deleteOne("audit_logs", {}));
  });
  await test("deactivated staff lose access immediately", async () => {
    const admin = await must(sunAdmin, SUN);
    const desk = await memberOf(sunDesk, SUN);
    assert((await admin.updateOne("organization_members", { _id: desk._id }, { status: "inactive" }))?.status === "inactive", "not deactivated");
    assert((await as(sunDesk, SUN)) === null, "inactive member still resolves");
    await admin.updateOne("organization_members", { _id: desk._id }, { status: "active" });
  });
  await test("invited users get access only after accepting, without sensitive permissions", async () => {
    const invitee = new ObjectId();
    await usersCol(db).insertOne({ _id: invitee, email: "new.staff@example.com", passwordHash, fullName: "New Staff", businessName: "Sunrise Hotel", emailVerifiedAt: new Date(), createdAt: new Date(), updatedAt: new Date() });
    const admin = await must(sunAdmin, SUN);
    await admin.insert("organization_members", { userId: invitee, role: "client_staff", status: "invited", permissions: ["view_calls"] });
    assert((await as(invitee, SUN)) === null, "invited user has access before accepting");
    assert((await acceptInvitations(invitee)) === 1, "not accepted");
    const m = await memberOf(invitee, SUN);
    assert(m.status === "active", "not active");
    assert(!m.permissions.some((p: string) => ["manage_team", "manage_workflows", "manage_integrations", "manage_billing"].includes(p)), "sensitive permission by default");
    assert((m.invitedBy as ObjectId).equals(sunAdmin), "invitedBy not recorded from the session");
    assert((await as(invitee, SUN)) !== null && (await as(invitee, GV)) === null, "wrong organization access");
  });
  await test("invitedBy and timestamps cannot be forged on insert", async () => {
    const admin = await must(sunAdmin, SUN);
    await refused(async () => admin.insert("organization_members", { userId: new ObjectId(), role: "client_staff", status: "invited", permissions: [], invitedBy: gvAdmin }), /can't be changed/);
  });

  // -------------------------------------------------------------------------
  group("9. Billing and integration access are restricted");
  for (const [label, user] of [["staff without manage_billing", sunDesk], ["team-manager staff", sunRes]] as const) {
    await test(`${label}: no billing documents`, async () => {
      const t = await must(user, SUN);
      for (const e of ["subscriptions", "invoices", "payments", "usage_records"] as const) assert((await t.count(e)) === 0, `${e} visible`);
    });
    await test(`${label}: no integration, workflow or greeting documents`, async () => {
      const t = await must(user, SUN);
      for (const e of ["call_provider_accounts", "whatsapp_provider_accounts", "call_workflows", "greeting_settings"] as const) assert((await t.count(e)) === 0, `${e} visible`);
    });
  }
  await test("team managers see only seat numbers, not the subscription", async () => {
    const t = await must(sunRes, SUN);
    const seats = await t.teamSeats();
    assert(seats.limit === 10 && seats.used >= 3, JSON.stringify(seats));
    await refused(async () => (async () => (await must(sunDesk, SUN)).teamSeats())());
  });
  await test("admins read billing but cannot write it", async () => {
    const t = await must(sunAdmin, SUN);
    assert((await t.count("invoices")) > 0, "no invoices");
    await refused(async () => t.updateOne("subscriptions", {}, { planId: "enterprise" }));
    await refused(async () => t.insert("invoices", { invoiceNumber: "X", amount: 0 }));
    await refused(async () => t.insert("payments", { amount: 0 }));
  });
  await test("connection status cannot be set from the app", async () => {
    const t = await must(sunAdmin, SUN);
    await refused(async () => t.updateOne("call_provider_accounts", {}, { status: "live" }), /can't be changed/);
    await refused(async () => t.updateOne("whatsapp_provider_accounts", {}, { health: "healthy" }), /can't be changed/);
    await refused(async () => t.updateOne("phone_numbers", {}, { status: "live" }), /can't be changed/);
    await refused(async () => t.updateMany("phone_numbers", {}, { status: "live" }), /can't be changed/);
  });
  await test("granting manage_billing to staff opens billing (explicit authorization)", async () => {
    const admin = await must(gvAdmin, GV);
    const m = await memberOf(gvGuest, GV);
    await admin.updateOne("organization_members", { _id: m._id }, { permissions: [...m.permissions, "manage_billing"] });
    assert((await (await must(gvGuest, GV)).count("invoices")) > 0, "still hidden");
    await admin.updateOne("organization_members", { _id: m._id }, { permissions: m.permissions });
    assert((await (await must(gvGuest, GV)).count("invoices")) === 0, "still visible after revoke");
  });

  // -------------------------------------------------------------------------
  group("Other guards");
  await test("template approval cannot be set by users", async () => {
    const t = await must(sunAdmin, SUN);
    await refused(async () => t.insert("whatsapp_templates", { name: "probe", category: "utility", language: "en_GB", header: null, body: "Hi", footer: null, variables: [], status: "approved" }), /provider/);
    const draft = first(await t.find("whatsapp_templates", { status: "draft" }));
    await refused(async () => t.updateOne("whatsapp_templates", { _id: draft._id }, { status: "approved" }), /provider/);
  });
  await test("editing an approved template sends it back to draft", async () => {
    const t = await must(sunAdmin, SUN);
    const tpl = first(await t.find("whatsapp_templates", { name: "missed_call_follow_up" }));
    const doc = await t.updateOne("whatsapp_templates", { _id: tpl._id }, { body: `${tpl.body} Thanks!` });
    assert(doc?.status === "draft", `status ${doc?.status}`);
  });
  await test("approved templates cannot be deleted", async () => {
    const t = await must(sunAdmin, SUN);
    const approved = first(await t.find("whatsapp_templates", { status: "approved" }));
    assert(approved && (await t.deleteOne("whatsapp_templates", { _id: approved._id })) === false, "deleted");
  });
  await test("support replies cannot impersonate RingFlow support", async () => {
    const t = await must(sunAdmin, SUN);
    const ticket = first(await t.find("support_tickets", {}, { limit: 1 }));
    await refused(async () => t.insert("support_replies", { ticketId: ticket._id, body: "x", authorType: "support" }), /can't be changed/);
    const id = await t.insert("support_replies", { ticketId: ticket._id, authorName: "Amelia Hart", body: "Thanks" });
    const reply = await raw("support_replies").findOne({ _id: id });
    assert(reply?.authorType === "customer" && reply.authorId.equals(sunAdmin), "reply author not set by the server");
    await refused(async () => t.updateOne("support_tickets", { _id: ticket._id }, { status: "resolved" }), /reopen or close/);
    await refused(async () => t.insert("support_replies", { ticketId: (await raw("support_tickets").findOne({ organizationId: GV }))!._id, authorName: "x", body: "x" }), /wasn't found/);
  });
  await test("notifications: only your own, and only readAt", async () => {
    const t = await must(sunAdmin, SUN);
    const visible = await t.find("notifications");
    assert(visible.length > 0 && visible.every((n) => n.userId.equals(sunAdmin)), "saw others' notifications");
    await refused(async () => t.updateMany("notifications", {}, { title: "x" }), /can't be changed/);
    assert((await t.updateMany("notifications", { readAt: null }, { readAt: new Date() })) > 0, "could not mark read");
    assert((await raw("notifications").countDocuments({ userId: { $ne: sunAdmin }, readAt: null })) > 0, "marked others' notifications");
  });
  await test("integrations: admins can rename and relabel, but cannot set a provider or number live", async () => {
    const t = await must(sunAdmin, SUN);
    const provider = first(await t.find("call_provider_accounts"));
    assert((await t.updateOne("call_provider_accounts", { _id: provider._id }, { displayName: "Main line provider" }))?.displayName === "Main line provider", "rename failed");
    const primary = first(await t.find("phone_numbers", { isPrimary: true }));
    assert((await t.updateOne("phone_numbers", { _id: primary._id }, { label: "Front desk" }))?.label === "Front desk", "relabel failed");
    await refused(async () => t.updateOne("call_provider_accounts", { _id: provider._id }, { status: "live" }));
    await refused(async () => t.updateOne("call_provider_accounts", { _id: provider._id }, { isDemo: false }));
  });
  await test("support: any member can open a ticket; number, status and author are set by the server", async () => {
    const t = await must(sunDesk, SUN);
    const id = await t.insert("support_tickets", { subject: "Help please", description: "Details", category: "general", priority: "high" });
    const doc = await raw("support_tickets").findOne({ _id: id });
    assert(doc?.status === "open" && doc.createdBy.equals(sunDesk) && doc.organizationId.equals(SUN) && doc.number > 0, JSON.stringify(doc));
    await refused(async () => t.insert("support_tickets", { subject: "Sneaky", description: "x", category: "general", priority: "low", status: "resolved" }), /can't be changed/);
  });
  await test("seed --reset: deleting a demo organization removes only its own data", async () => {
    const gvBefore = await Promise.all(Object.values(TENANT_COLLECTIONS).map((c) => raw(c).countDocuments({ organizationId: GV })));
    assert(await deleteSampleOrganization(db, "sunrise-hotel"), "delete failed");
    for (const c of Object.values(TENANT_COLLECTIONS)) assert((await raw(c).countDocuments({ organizationId: SUN })) === 0, `${c} left behind`);
    const gvAfter = await Promise.all(Object.values(TENANT_COLLECTIONS).map((c) => raw(c).countDocuments({ organizationId: GV })));
    assert(JSON.stringify(gvBefore) === JSON.stringify(gvAfter), "other organization changed");
  });

  await closeDb();
  await mongod.stop();

  // -------------------------------------------------------------------------
  let lastGroup = "";
  for (const r of results) {
    if (r.group !== lastGroup) {
      console.log(`\n${r.group}`);
      lastGroup = r.group;
    }
    console.log(`  ${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.ok ? "" : `\n        ${r.detail}`}`);
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
