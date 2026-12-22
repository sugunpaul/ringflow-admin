import "server-only";

import { ObjectId, type Db, type Document, type Filter, type FindOptions, type Sort } from "mongodb";
import { ALL_PERMISSIONS, SENSITIVE_PERMISSIONS, isPermission, type MemberRole, type Permission } from "@/lib/auth/permissions";
import { nextSequence } from "@/lib/db/mongodb";
import { SYSTEM_COLLECTIONS, TENANT_COLLECTIONS, type MemberDoc, type TenantDocs, type TenantEntity } from "@/lib/db/schema";

/**
 * Tenant isolation for MongoDB.
 *
 * MongoDB has no row-level security, so this module plays that role. It is the
 * only code that touches tenant collections (an ESLint rule forbids importing
 * the raw collections anywhere else). For every operation it:
 *
 *   1. adds `organizationId` from the signed-in member's own membership: never
 *      from the request;
 *   2. adds the role scope (staff only see records assigned to them, billing
 *      needs manage_billing, and so on), mirroring the former RLS policies;
 *   3. accepts writes only to an allow-list of fields per collection (the
 *      former column grants), so `organizationId`, connection status, approval
 *      status, billing data and audit entries can't be written by users;
 *   4. runs the former trigger guards (no self-escalation, no reassignment by
 *      staff, template approval, ticket status) and writes the audit log.
 *
 * Collection validators in lib/db/schema.ts additionally require
 * `organizationId` on every tenant document.
 */

export interface TenantContext {
  orgId: ObjectId;
  userId: ObjectId;
  role: MemberRole;
  permissions: readonly Permission[];
}

/** Effective permissions of a membership: Client Admins hold every permission. */
export function effectivePermissions(member: Pick<MemberDoc, "role" | "permissions">): readonly Permission[] {
  return member.role === "client_admin" ? ALL_PERMISSIONS : member.permissions.filter(isPermission);
}

/**
 * The tenant context for a user in one organization, from their own ACTIVE
 * membership, or null. Invited and deactivated members get nothing.
 */
export async function tenantForMember(db: Db, userId: ObjectId, orgId: ObjectId): Promise<TenantDb | null> {
  const m = await db.collection<MemberDoc>(TENANT_COLLECTIONS.organization_members).findOne({ organizationId: orgId, userId, status: "active" });
  return m ? new TenantDb(db, { orgId, userId, role: m.role, permissions: effectivePermissions(m) }) : null;
}

/** A refused operation. `message` is safe to show to the user. */
export class TenantAccessError extends Error {
  constructor(message = "You don't have permission to do that.") {
    super(message);
    this.name = "TenantAccessError";
  }
}

type Doc<E extends TenantEntity> = TenantDocs[E];
type Scope = Filter<Document> | null; // null: no access at all
type Op = "insert" | "update" | "delete";

interface Rule {
  /** Fields a user may supply. Everything else is refused. */
  fields?: readonly string[];
  /** Which documents the user may change (combined with organizationId). null = none. */
  scope?: (t: TenantDb) => Promise<Scope> | Scope;
  /** Who may insert. */
  allow?: (t: TenantDb) => boolean;
}

const ALL: Scope = {};

/** Former RLS SELECT policies. */
const READ: { [E in TenantEntity]: (t: TenantDb) => Promise<Scope> | Scope } = {
  organization_members: () => ALL,
  organization_settings: () => ALL,
  greeting_settings: (t) => (t.has("manage_workflows") ? ALL : null),
  call_provider_accounts: (t) => (t.has("manage_integrations") ? ALL : null),
  whatsapp_provider_accounts: (t) => (t.has("manage_integrations") ? ALL : null),
  phone_numbers: () => ALL,
  call_workflows: (t) => (t.has("manage_workflows") ? ALL : null),
  calls: (t) => (t.isAdmin ? ALL : t.has("view_calls") ? { assignedTo: t.ctx.userId } : null),
  call_events: async (t) => (t.isAdmin ? ALL : t.has("view_calls") ? { callId: { $in: await t.assignedIds("calls") } } : null),
  consent_records: async (t) => {
    if (t.isAdmin) return ALL;
    const or: Filter<Document>[] = [];
    if (t.has("view_calls")) or.push({ callId: { $in: await t.assignedIds("calls") } });
    if (t.has("view_enquiries")) or.push({ enquiryId: { $in: await t.assignedIds("enquiries") } });
    return or.length ? { $or: or } : null;
  },
  enquiries: (t) => (t.isAdmin ? ALL : t.has("view_enquiries") ? { assignedTo: t.ctx.userId } : null),
  whatsapp_templates: (t) => (t.has("view_whatsapp") || t.has("manage_whatsapp") ? ALL : null),
  // Staff see conversations linked to a call or enquiry assigned to them.
  whatsapp_messages: async (t) =>
    t.isAdmin
      ? ALL
      : t.has("view_whatsapp")
        ? { $or: [{ callId: { $in: await t.assignedIds("calls") } }, { enquiryId: { $in: await t.assignedIds("enquiries") } }] }
        : null,
  subscriptions: (t) => (t.has("manage_billing") ? ALL : null),
  usage_records: (t) => (t.has("manage_billing") ? ALL : null),
  invoices: (t) => (t.has("manage_billing") ? ALL : null),
  payments: (t) => (t.has("manage_billing") ? ALL : null),
  support_tickets: () => ALL,
  support_replies: () => ALL,
  notifications: (t) => ({ userId: t.ctx.userId }),
  audit_logs: (t) => (t.has("manage_team") ? ALL : { actorId: t.ctx.userId }),
};

const perm = (p: Permission) => (t: TenantDb) => (t.has(p) ? ALL : null);

/** Former column grants + RLS INSERT/UPDATE/DELETE policies. Missing entry = refused. */
const WRITE: Partial<Record<TenantEntity, Partial<Record<Op, Rule>>>> = {
  organization_members: {
    insert: { fields: ["userId", "role", "status", "permissions", "jobTitle"], allow: (t) => t.has("manage_team") },
    // Your own membership is refused explicitly by guardMember (no self-escalation or self-demotion).
    update: { fields: ["role", "status", "permissions", "jobTitle"], scope: perm("manage_team") },
  },
  organization_settings: {
    update: {
      fields: ["businessEmail", "businessPhone", "addressLine1", "addressLine2", "city", "region", "postalCode", "country", "website", "timezone", "workingDays", "openingTime", "closingTime", "defaultLanguage", "notificationPreferences"],
      scope: (t) => (t.isAdmin ? ALL : null),
    },
  },
  greeting_settings: {
    update: {
      fields: ["businessGreeting", "welcomeMessage", "language", "voiceGender", "voiceStyle", "speakingRate", "namePronunciation", "businessHoursGreeting", "afterHoursGreeting", "holidayGreeting", "fallbackMessage"],
      scope: perm("manage_workflows"),
    },
  },
  call_provider_accounts: { update: { fields: ["displayName", "publicConfig"], scope: perm("manage_integrations") } },
  whatsapp_provider_accounts: { update: { fields: ["displayName", "publicConfig"], scope: perm("manage_integrations") } },
  phone_numbers: { update: { fields: ["label", "isPrimary"], scope: perm("manage_integrations") } },
  call_workflows: {
    insert: { fields: ["name", "description", "isActive", "priority", "phoneNumberId", "config"], allow: (t) => t.has("manage_workflows") },
    update: { fields: ["name", "description", "isActive", "priority", "phoneNumberId", "config"], scope: perm("manage_workflows") },
    delete: { scope: perm("manage_workflows") },
  },
  calls: {
    update: {
      fields: ["callerName", "notes", "assignedTo"],
      scope: (t) => (t.isAdmin ? ALL : t.has("manage_calls") ? { assignedTo: t.ctx.userId } : null),
    },
  },
  enquiries: {
    insert: {
      fields: ["callId", "customerName", "phone", "email", "source", "status", "assignedTo", "notes", "followUpDate"],
      allow: (t) => t.isAdmin || t.has("manage_enquiries"),
    },
    update: {
      fields: ["customerName", "phone", "email", "source", "status", "assignedTo", "notes", "followUpDate"],
      scope: (t) => (t.isAdmin ? ALL : t.has("manage_enquiries") ? { assignedTo: t.ctx.userId } : null),
    },
  },
  whatsapp_templates: {
    insert: { fields: ["name", "category", "language", "header", "body", "footer", "variables", "status"], allow: (t) => t.has("manage_whatsapp") },
    update: { fields: ["name", "category", "language", "header", "body", "footer", "variables", "status"], scope: perm("manage_whatsapp") },
    delete: { scope: (t) => (t.has("manage_whatsapp") ? { status: { $in: ["draft", "submitted", "paused", "rejected"] } } : null) },
  },
  support_tickets: {
    insert: { fields: ["subject", "description", "category", "priority"], allow: () => true },
    update: { fields: ["status", "priority"], scope: () => ALL },
  },
  support_replies: { insert: { fields: ["ticketId", "authorName", "body"], allow: () => true } },
  notifications: { update: { fields: ["readAt"], scope: (t) => ({ userId: t.ctx.userId }) } },
};

/** Entities whose changes are written to the audit log (former audit triggers). */
const AUDITED: Partial<Record<TenantEntity, readonly Op[]>> = {
  organization_settings: ["update"],
  greeting_settings: ["update"],
  organization_members: ["insert", "update", "delete"],
  call_workflows: ["insert", "update", "delete"],
  calls: ["update"],
  enquiries: ["insert", "update"],
  whatsapp_templates: ["insert", "update", "delete"],
  support_tickets: ["insert"],
  call_provider_accounts: ["update"],
  whatsapp_provider_accounts: ["update"],
  phone_numbers: ["update"],
};

const CONTENT_FIELDS = ["body", "header", "footer", "variables", "language", "category"] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export class TenantDb {
  private assigned = new Map<string, Promise<ObjectId[]>>();

  constructor(
    readonly db: Db,
    readonly ctx: TenantContext,
    /** Organization-wide read access granted by an explicit permission check (reports). */
    private readonly orgWideRead = false,
  ) {}

  get isAdmin(): boolean {
    return this.ctx.role === "client_admin";
  }

  has(permission: Permission): boolean {
    return this.isAdmin || this.ctx.permissions.includes(permission);
  }

  /**
   * Organization-wide reads for aggregate reports, like the former SECURITY
   * DEFINER report function: allowed only with the given permission.
   */
  orgWide(permission: Permission): TenantDb {
    if (!this.has(permission)) throw new TenantAccessError("You do not have permission to view reports for this organization.");
    return new TenantDb(this.db, this.ctx, true);
  }

  /** Ids of calls or enquiries assigned to the signed-in user (cached per request). */
  assignedIds(entity: "calls" | "enquiries"): Promise<ObjectId[]> {
    let p = this.assigned.get(entity);
    if (!p) {
      p = this.raw(entity)
        .find({ organizationId: this.ctx.orgId, assignedTo: this.ctx.userId }, { projection: { _id: 1 } })
        .map((d) => d._id as ObjectId)
        .toArray();
      this.assigned.set(entity, p);
    }
    return p;
  }

  private raw(entity: TenantEntity) {
    return this.db.collection<Document>(TENANT_COLLECTIONS[entity]);
  }

  /** organizationId + role scope + the caller's filter, or null when the user can't read this entity. */
  private async readFilter(entity: TenantEntity, filter: Filter<Document> = {}): Promise<Filter<Document> | null> {
    const scope = this.orgWideRead ? ALL : await READ[entity](this);
    if (scope === null) return null;
    const parts = [filter, scope].filter((f) => Object.keys(f).length > 0);
    return { organizationId: this.ctx.orgId, ...(parts.length ? { $and: parts } : {}) };
  }

  async canRead(entity: TenantEntity): Promise<boolean> {
    return (this.orgWideRead ? ALL : await READ[entity](this)) !== null;
  }

  async find<E extends TenantEntity>(
    entity: E,
    filter: Filter<Document> = {},
    opts: { sort?: Sort; skip?: number; limit?: number; projection?: Document } = {},
  ): Promise<Doc<E>[]> {
    const f = await this.readFilter(entity, filter);
    if (!f) return [];
    const options: FindOptions = {};
    if (opts.projection) options.projection = opts.projection;
    let cursor = this.raw(entity).find(f, options);
    if (opts.sort) cursor = cursor.sort(opts.sort);
    if (opts.skip) cursor = cursor.skip(opts.skip);
    if (opts.limit) cursor = cursor.limit(opts.limit);
    return (await cursor.toArray()) as unknown as Doc<E>[];
  }

  async findOne<E extends TenantEntity>(entity: E, filter: Filter<Document> = {}): Promise<Doc<E> | null> {
    const f = await this.readFilter(entity, filter);
    if (!f) return null;
    return (await this.raw(entity).findOne(f)) as unknown as Doc<E> | null;
  }

  async count(entity: TenantEntity, filter: Filter<Document> = {}): Promise<number> {
    const f = await this.readFilter(entity, filter);
    return f ? this.raw(entity).countDocuments(f) : 0;
  }

  /** Aggregation that always starts from the caller's readable documents. */
  async aggregate<T extends Document = Document>(entity: TenantEntity, pipeline: Document[]): Promise<T[]> {
    const f = await this.readFilter(entity);
    if (!f) return [];
    // These stages read other collections, replace the input or write, and could
    // reach other tenants' data. Checked at any depth ($facet sub-pipelines too).
    const forbidden = findForbiddenStage(pipeline);
    if (forbidden) throw new TenantAccessError(`${forbidden} is not allowed in tenant aggregations`);
    return (await this.raw(entity).aggregate<T>([{ $match: f }, ...pipeline]).toArray()) as T[];
  }

  // ---------------------------------------------------------------------------
  // Writes
  // ---------------------------------------------------------------------------

  private rule(entity: TenantEntity, op: Op): Rule {
    const rule = WRITE[entity]?.[op];
    if (!rule) throw new TenantAccessError();
    return rule;
  }

  private checkFields(entity: TenantEntity, op: Op, values: Record<string, unknown>) {
    const allowed = this.rule(entity, op).fields ?? [];
    const bad = Object.keys(values).filter((k) => !allowed.includes(k));
    if (bad.length) throw new TenantAccessError(`These fields can't be changed: ${bad.join(", ")}.`);
  }

  private async writeFilter(entity: TenantEntity, op: "update" | "delete", filter: Filter<Document>): Promise<Filter<Document> | null> {
    const rule = this.rule(entity, op);
    const scope = rule.scope ? await rule.scope(this) : null;
    if (scope === null) return null;
    const parts = [filter, scope].filter((f) => Object.keys(f).length > 0);
    return { organizationId: this.ctx.orgId, ...(parts.length ? { $and: parts } : {}) };
  }

  /** Inserts one document owned by the open organization. Returns its id. */
  async insert<E extends TenantEntity>(entity: E, values: Record<string, unknown>): Promise<ObjectId> {
    const rule = this.rule(entity, "insert");
    if (!rule.allow?.(this)) throw new TenantAccessError();
    this.checkFields(entity, "insert", values);

    const now = new Date();
    const doc: Record<string, unknown> = { ...values };
    await this.beforeInsert(entity, doc, now);
    const _id = new ObjectId();
    await this.raw(entity).insertOne({ ...doc, _id, organizationId: this.ctx.orgId });
    await this.afterInsert(entity, { ...doc, _id });
    if (AUDITED[entity]?.includes("insert")) await this.audit(`${entity}.insert`, entity, _id, summarize(entity, "insert", doc));
    return _id;
  }

  /**
   * Updates one document the caller may change. Returns the updated document,
   * or null when it doesn't exist or isn't writable by this user (the two are
   * indistinguishable, as with RLS).
   */
  async updateOne<E extends TenantEntity>(entity: E, filter: Filter<Document>, values: Record<string, unknown>): Promise<Doc<E> | null> {
    this.checkFields(entity, "update", values);
    const f = await this.writeFilter(entity, "update", filter);
    if (!f) throw new TenantAccessError();
    const current = await this.raw(entity).findOne(f);
    if (!current) return null;

    const set: Record<string, unknown> = { ...values };
    await this.beforeUpdate(entity, current, set);
    const changed = Object.keys(set).filter((k) => !same(set[k], current[k]));
    if (changed.length === 0) return current as unknown as Doc<E>;
    if ("updatedAt" in current || entity !== "notifications") set.updatedAt = new Date();

    const updated = await this.raw(entity).findOneAndUpdate({ _id: current._id, organizationId: this.ctx.orgId }, { $set: set }, { returnDocument: "after" });
    if (AUDITED[entity]?.includes("update")) {
      await this.audit(`${entity}.update`, entity, current._id as ObjectId, summarize(entity, "update", { ...current, ...set }), { changed: changed.sort() });
    }
    return updated as unknown as Doc<E> | null;
  }

  /** Updates every writable match. Only for collections without per-document guards. */
  async updateMany(entity: "notifications" | "phone_numbers", filter: Filter<Document>, values: Record<string, unknown>): Promise<number> {
    this.checkFields(entity, "update", values);
    const f = await this.writeFilter(entity, "update", filter);
    if (!f) throw new TenantAccessError();
    const set = entity === "notifications" ? values : { ...values, updatedAt: new Date() };
    return (await this.raw(entity).updateMany(f, { $set: set })).modifiedCount;
  }

  async deleteOne(entity: TenantEntity, filter: Filter<Document>): Promise<boolean> {
    const f = await this.writeFilter(entity, "delete", filter);
    if (!f) throw new TenantAccessError();
    const doc = await this.raw(entity).findOneAndDelete(f);
    if (!doc) return false;
    if (entity === "call_workflows") {
      await this.raw("calls").updateMany({ organizationId: this.ctx.orgId, workflowId: doc._id }, { $set: { workflowId: null } });
    }
    if (entity === "whatsapp_templates") {
      await this.raw("whatsapp_messages").updateMany({ organizationId: this.ctx.orgId, templateId: doc._id }, { $set: { templateId: null } });
    }
    if (AUDITED[entity]?.includes("delete")) await this.audit(`${entity}.delete`, entity, doc._id as ObjectId, summarize(entity, "delete", doc));
    return true;
  }

  // ---------------------------------------------------------------------------
  // Guards (former triggers)
  // ---------------------------------------------------------------------------

  /** A referenced document must belong to the same organization (former composite foreign keys). */
  private async assertSameOrg(entity: TenantEntity, id: unknown, label: string) {
    if (id === null || id === undefined) return;
    if (!(id instanceof ObjectId)) throw new TenantAccessError(`${label} isn't valid.`);
    const found = await this.raw(entity).countDocuments({ _id: id, organizationId: this.ctx.orgId }, { limit: 1 });
    if (!found) throw new TenantAccessError(`A linked ${label} wasn't found in your organization.`);
  }

  private async assertAssignable(userId: unknown) {
    if (userId === null || userId === undefined) return;
    if (!(userId instanceof ObjectId)) throw new TenantAccessError("That team member isn't valid.");
    const found = await this.raw("organization_members").countDocuments({ organizationId: this.ctx.orgId, userId }, { limit: 1 });
    if (!found) throw new TenantAccessError("That person isn't a member of your organization.");
  }

  private async beforeInsert(entity: TenantEntity, doc: Record<string, unknown>, now: Date) {
    const uid = this.ctx.userId;
    switch (entity) {
      case "enquiries":
        if (!this.isAdmin) doc.assignedTo = uid; // staff-created enquiries are theirs
        await this.assertAssignable(doc.assignedTo);
        await this.assertSameOrg("calls", doc.callId, "call");
        Object.assign(doc, { callId: doc.callId ?? null, createdBy: uid, isSample: false, createdAt: now, updatedAt: now });
        break;
      case "call_workflows":
        await this.assertSameOrg("phone_numbers", doc.phoneNumberId, "phone number");
        Object.assign(doc, { createdBy: uid, updatedBy: uid, isSample: false, createdAt: now, updatedAt: now });
        break;
      case "whatsapp_templates":
        if (doc.status === "approved" || doc.status === "rejected") throw new TenantAccessError("Template approval is set by the WhatsApp provider.");
        Object.assign(doc, { createdBy: uid, isSample: false, createdAt: now, updatedAt: now });
        break;
      case "support_tickets":
        Object.assign(doc, { number: await nextSequence(this.db, "support_ticket_number"), status: "open", createdBy: uid, lastReplyAt: null, isSample: false, createdAt: now, updatedAt: now });
        break;
      case "support_replies":
        await this.assertSameOrg("support_tickets", doc.ticketId, "ticket");
        Object.assign(doc, { authorId: uid, authorType: "customer", isSample: false, createdAt: now });
        break;
      case "organization_members":
        await this.guardMember("insert", null, doc);
        Object.assign(doc, { invitedBy: uid, lastActiveAt: null, createdAt: now, updatedAt: now });
        break;
    }
  }

  private async afterInsert(entity: TenantEntity, doc: Record<string, unknown>) {
    if (entity === "support_replies") {
      const ticket = await this.raw("support_tickets").findOne({ _id: doc.ticketId as ObjectId, organizationId: this.ctx.orgId });
      if (ticket) {
        const reopen = ticket.status === "awaiting_customer" || ticket.status === "resolved";
        await this.raw("support_tickets").updateOne(
          { _id: ticket._id },
          { $set: { lastReplyAt: doc.createdAt, updatedAt: new Date(), ...(reopen ? { status: "open" } : {}) } },
        );
      }
    }
  }

  private async beforeUpdate(entity: TenantEntity, current: Document, set: Record<string, unknown>) {
    switch (entity) {
      case "calls":
      case "enquiries":
        if ("assignedTo" in set && !same(set.assignedTo, current.assignedTo)) {
          if (!this.isAdmin) throw new TenantAccessError("Only client admins can reassign records.");
          await this.assertAssignable(set.assignedTo);
        }
        break;
      case "call_workflows":
        if ("phoneNumberId" in set) await this.assertSameOrg("phone_numbers", set.phoneNumberId, "phone number");
        set.updatedBy = this.ctx.userId;
        break;
      case "organization_settings":
      case "greeting_settings":
        set.updatedBy = this.ctx.userId;
        break;
      case "whatsapp_templates": {
        const providerOwned = current.status === "approved" || current.status === "rejected";
        if (set.status !== undefined && set.status !== current.status && (set.status === "approved" || set.status === "rejected")) {
          throw new TenantAccessError("Template approval is set by the WhatsApp provider.");
        }
        const statusKept = set.status === undefined || set.status === current.status;
        if (providerOwned && statusKept && CONTENT_FIELDS.some((k) => k in set && !same(set[k], current[k]))) set.status = "draft";
        break;
      }
      case "support_tickets":
        if (set.status !== undefined && set.status !== current.status && set.status !== "open" && set.status !== "closed") {
          throw new TenantAccessError("Customers can only reopen or close a ticket.");
        }
        break;
      case "organization_members":
        await this.guardMember("update", current, set);
        break;
    }
  }

  /** Former guard_member_changes trigger: no self-escalation, sensitive permissions for admins only, keep one admin. */
  private async guardMember(op: "insert" | "update", current: Document | null, next: Record<string, unknown>) {
    const actor = this.ctx.userId;
    const targetUser = (current?.userId ?? next.userId) as ObjectId | undefined;
    if (!(targetUser instanceof ObjectId)) throw new TenantAccessError("That user isn't valid.");
    if (targetUser.equals(actor)) {
      throw new TenantAccessError(op === "insert" ? "You cannot add or remove your own membership." : "You cannot change your own role, permissions or membership status.");
    }
    const role = (next.role ?? current?.role) as string;
    const permissions = ((next.permissions ?? current?.permissions ?? []) as string[]).slice();
    if (!this.isAdmin) {
      if (!this.has("manage_team")) throw new TenantAccessError("You do not have permission to manage the team.");
      if ((current && current.role === "client_admin") || role === "client_admin") throw new TenantAccessError("Only client admins can manage client admins.");
      const before = new Set<string>((current?.permissions as string[] | undefined) ?? []);
      const granted = permissions.filter((p) => !before.has(p));
      if (granted.some((p) => (SENSITIVE_PERMISSIONS as readonly string[]).includes(p))) throw new TenantAccessError("Only client admins can grant sensitive permissions.");
      if (granted.some((p) => !(this.ctx.permissions as readonly string[]).includes(p))) throw new TenantAccessError("You can only grant permissions you hold yourself.");
    }
    if (current && current.role === "client_admin" && current.status === "active") {
      const status = (next.status ?? current.status) as string;
      if (role !== "client_admin" || status !== "active") {
        const others = await this.raw("organization_members").countDocuments({
          organizationId: this.ctx.orgId,
          role: "client_admin",
          status: "active",
          _id: { $ne: current._id },
        });
        if (others === 0) throw new TenantAccessError("An organization must keep at least one active client admin.");
      }
    }
  }

  /** Renames the open organization (Client Admins only). */
  async renameOrganization(name: string): Promise<void> {
    if (!this.isAdmin) throw new TenantAccessError("Only client admins can change the business name.");
    const r = await this.db.collection(SYSTEM_COLLECTIONS.organizations).updateOne({ _id: this.ctx.orgId }, { $set: { name, updatedAt: new Date() } });
    if (r.modifiedCount) await this.audit("organizations.update", "organizations", this.ctx.orgId, `Organization renamed: ${name}`, { changed: ["name"] });
  }

  /**
   * Seats in use and the plan's team limit, for team managers. Reveals only
   * these two numbers, not the subscription (which needs manage_billing).
   */
  async teamSeats(): Promise<{ used: number; limit: number | null }> {
    if (!this.has("manage_team")) throw new TenantAccessError();
    const [used, sub] = await Promise.all([
      this.raw("organization_members").countDocuments({ organizationId: this.ctx.orgId, status: { $in: ["active", "invited"] } }),
      this.raw("subscriptions").findOne({ organizationId: this.ctx.orgId }, { projection: { teamMemberLimit: 1 } }),
    ]);
    return { used, limit: (sub?.teamMemberLimit as number | undefined) ?? null };
  }

  /** Append-only audit log. There is no update or delete path for audit entries. */
  async audit(action: string, entityType: string, entityId: ObjectId | null, summary: string, details: Record<string, unknown> = {}) {
    await this.raw("audit_logs").insertOne({
      organizationId: this.ctx.orgId,
      actorId: this.ctx.userId,
      action: action.slice(0, 80),
      entityType: entityType.slice(0, 60),
      entityId,
      summary: summary.slice(0, 300),
      details,
      createdAt: new Date(),
    });
  }
}

const FORBIDDEN_STAGES = new Set(["$lookup", "$unionWith", "$graphLookup", "$out", "$merge", "$documents", "$collStats", "$indexStats", "$currentOp", "$listSessions", "$changeStream"]);

function findForbiddenStage(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const v of value) {
      const found = findForbiddenStage(v);
      if (found) return found;
    }
    return null;
  }
  if (value && typeof value === "object" && !(value instanceof ObjectId) && !(value instanceof Date)) {
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_STAGES.has(k)) return k;
      const found = findForbiddenStage(v);
      if (found) return found;
    }
  }
  return null;
}

function summarize(entity: TenantEntity, op: Op, doc: Record<string, unknown>): string {
  const label = entity.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  const name = (doc.name ?? doc.customerName ?? doc.subject ?? "") as string;
  return `${label} ${op === "insert" ? "insert" : op}${name ? `: ${name}` : ""}`;
}
