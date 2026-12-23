import "server-only";

import type { Db, Document, IndexDescription, ObjectId } from "mongodb";

// =============================================================================
// Document types (MongoDB stores camelCase fields, like Phase 1)
// =============================================================================

type Id = ObjectId;
type Ymd = string; // calendar date, "YYYY-MM-DD", in the organization's timezone

export type MemberRole = "client_admin" | "client_staff";
export type MemberStatus = "invited" | "active" | "inactive";
export type IntegrationStatus = "not_connected" | "demo_only" | "configured" | "error" | "live";

/** Shared with Phase 1 (ringflow-main), which owns the collection's validator. */
export interface UserDoc {
  _id: Id;
  email: string; // lower-cased, unique
  passwordHash: string; // scrypt (same format as Phase 1); "!unset$..." until an invited user chooses one
  fullName: string;
  businessName: string; // required by Phase 1's validator
  emailVerifiedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface WorkspaceSessionDoc {
  _id: Id;
  tokenHash: string;
  userId: Id;
  createdAt: Date;
  expiresAt: Date;
}

export type AuthTokenPurpose = "verify_email" | "reset_password" | "invite";
export interface AuthTokenDoc {
  _id: Id;
  tokenHash: string;
  userId: Id;
  purpose: AuthTokenPurpose;
  createdAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface OrganizationDoc {
  _id: Id;
  name: string;
  slug: string;
  isSample: boolean;
  /** Set by the Super Admin. Missing on older documents (= active). Suspended organizations can't be opened. */
  status?: "active" | "suspended";
  createdAt: Date;
  updatedAt: Date;
}

interface Tenant {
  _id: Id;
  /** Every tenant-owned document carries its organization. Required by the collection validator. */
  organizationId: Id;
}

export interface MemberDoc extends Tenant {
  userId: Id;
  role: MemberRole;
  status: MemberStatus;
  permissions: string[];
  jobTitle: string | null;
  invitedBy: Id | null;
  lastActiveAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrganizationSettingsDoc extends Tenant {
  businessEmail: string | null;
  businessPhone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
  website: string | null;
  timezone: string;
  workingDays: number[]; // ISO weekday numbers, 1 = Monday
  openingTime: string; // "HH:MM"
  closingTime: string;
  defaultLanguage: string;
  notificationPreferences: Record<string, boolean>;
  updatedBy: Id | null;
  updatedAt: Date;
}

export interface GreetingSettingsDoc extends Tenant {
  businessGreeting: string;
  welcomeMessage: string;
  language: string;
  voiceGender: "female" | "male" | "neutral";
  voiceStyle: "warm" | "professional" | "energetic" | "calm";
  speakingRate: number;
  namePronunciation: string;
  businessHoursGreeting: string;
  afterHoursGreeting: string;
  holidayGreeting: string;
  fallbackMessage: string;
  updatedBy: Id | null;
  updatedAt: Date;
}

interface ProviderBase extends Tenant {
  provider: string;
  displayName: string;
  status: IntegrationStatus;
  configComplete: boolean;
  health: "unknown" | "healthy" | "degraded" | "down";
  /** Non-secret settings only. */
  publicConfig: Record<string, unknown>;
  isDemo: boolean;
  lastCheckedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
export type CallProviderDoc = ProviderBase;
export interface WhatsappProviderDoc extends ProviderBase {
  businessDisplayName: string | null;
  senderNumber: string | null;
}

/** Secrets. Never read by tenant code: only lib/db/credentials (server jobs, later phases). */
export interface IntegrationCredentialDoc extends Tenant {
  providerKind: "call" | "whatsapp";
  providerAccountId: Id;
  secretName: string;
  secretCiphertext: string;
  updatedAt: Date;
}

export interface PhoneNumberDoc extends Tenant {
  e164: string;
  label: string;
  isPrimary: boolean;
  status: IntegrationStatus;
  callProviderAccountId: Id | null;
  isSample: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface WorkflowDoc extends Tenant {
  name: string;
  description: string;
  isActive: boolean;
  priority: number;
  phoneNumberId: Id | null;
  config: Record<string, unknown>;
  isSample: boolean;
  createdBy: Id | null;
  updatedBy: Id | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CallDoc extends Tenant {
  phoneNumberId: Id | null;
  workflowId: Id | null;
  callerNumber: string;
  callerName: string | null;
  direction: "inbound" | "outbound";
  status: "answered" | "missed" | "busy" | "failed" | "in_progress";
  startedAt: Date;
  answeredAt: Date | null;
  endedAt: Date | null;
  durationSeconds: number;
  assignedTo: Id | null;
  notes: string | null;
  isSample: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CallEventDoc extends Tenant {
  callId: Id;
  eventType: string;
  label: string;
  occurredAt: Date;
}

export interface EnquiryDoc extends Tenant {
  callId: Id | null;
  customerName: string;
  phone: string | null;
  email: string | null;
  source: "missed_call" | "answered_call" | "whatsapp" | "website" | "walk_in" | "other";
  status: "new" | "contacted" | "in_progress" | "converted" | "closed";
  assignedTo: Id | null;
  notes: string | null;
  followUpDate: Ymd | null;
  isSample: boolean;
  createdBy: Id | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConsentDoc extends Tenant {
  callId: Id | null;
  enquiryId: Id | null;
  customerNumber: string;
  channel: "whatsapp" | "sms" | "email";
  status: "granted" | "declined" | "withdrawn";
  capturedVia: "ivr_keypress" | "verbal" | "web_form" | "manual";
  capturedAt: Date;
  isSample: boolean;
}

export interface TemplateDoc extends Tenant {
  name: string;
  category: "utility" | "marketing" | "authentication";
  language: string;
  header: string | null;
  body: string;
  footer: string | null;
  variables: string[];
  status: "draft" | "submitted" | "approved" | "rejected" | "paused";
  isSample: boolean;
  createdBy: Id | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MessageDoc extends Tenant {
  templateId: Id | null;
  customerNumber: string;
  customerName: string | null;
  direction: "outbound" | "inbound";
  content: string;
  status: "pending" | "sent" | "delivered" | "failed";
  failureReason: string | null;
  sentAt: Date | null;
  deliveredAt: Date | null;
  callId: Id | null;
  enquiryId: Id | null;
  isSample: boolean;
  createdAt: Date;
}

export interface SubscriptionDoc extends Tenant {
  planId: "starter" | "professional" | "enterprise";
  planName: string;
  status: "trialing" | "active" | "past_due" | "canceled";
  billingInterval: "month" | "year";
  priceAmount: number | null;
  currency: string;
  callMinutesAllowance: number;
  whatsappMessageAllowance: number;
  teamMemberLimit: number;
  currentPeriodStart: Ymd;
  currentPeriodEnd: Ymd;
  cancelAtPeriodEnd: boolean;
  isSample: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface UsageDoc extends Tenant {
  metric: "call_minutes" | "whatsapp_messages";
  quantity: number;
  recordedFor: Ymd;
  sourceType: "call" | "whatsapp_message" | "adjustment" | null;
  sourceId: Id | null;
  isSample: boolean;
  createdAt: Date;
}

export interface InvoiceDoc extends Tenant {
  invoiceNumber: string;
  periodStart: Ymd;
  periodEnd: Ymd;
  amount: number;
  currency: string;
  status: "draft" | "open" | "paid" | "void" | "uncollectible";
  issuedAt: Date;
  dueAt: Date | null;
  paidAt: Date | null;
  isSample: boolean;
}

export interface PaymentDoc extends Tenant {
  invoiceId: Id | null;
  amount: number;
  currency: string;
  status: "succeeded" | "failed" | "pending" | "refunded";
  methodLabel: string | null; // display only, e.g. "Visa ending 4242"; never card numbers
  paidAt: Date;
  isSample: boolean;
}

export interface TicketDoc extends Tenant {
  number: number;
  subject: string;
  description: string;
  category: "general" | "billing" | "technical" | "integrations" | "account";
  priority: "low" | "normal" | "high" | "urgent";
  status: "open" | "in_progress" | "awaiting_customer" | "resolved" | "closed";
  createdBy: Id | null;
  lastReplyAt: Date | null;
  isSample: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReplyDoc extends Tenant {
  ticketId: Id;
  authorId: Id | null;
  authorType: "customer" | "support";
  authorName: string;
  body: string;
  isSample: boolean;
  createdAt: Date;
}

export interface NotificationDoc extends Tenant {
  userId: Id;
  category: string;
  title: string;
  body: string;
  link: string | null;
  readAt: Date | null;
  isSample: boolean;
  createdAt: Date;
}

export interface AuditDoc extends Tenant {
  actorId: Id | null;
  action: string;
  entityType: string;
  entityId: Id | null;
  summary: string;
  details: Record<string, unknown>;
  createdAt: Date;
}

export interface CounterDoc {
  _id: string;
  seq: number;
}

// =============================================================================
// Collections
// =============================================================================

/** Tenant-owned collections, keyed by the name tenant code uses. */
export const TENANT_COLLECTIONS = {
  organization_members: "organization_members",
  organization_settings: "organization_settings",
  greeting_settings: "greeting_settings",
  call_provider_accounts: "call_provider_accounts",
  whatsapp_provider_accounts: "whatsapp_provider_accounts",
  phone_numbers: "phone_numbers",
  call_workflows: "call_workflows",
  calls: "calls",
  call_events: "call_events",
  enquiries: "enquiries",
  consent_records: "consent_records",
  whatsapp_templates: "whatsapp_templates",
  whatsapp_messages: "whatsapp_messages",
  subscriptions: "subscriptions",
  usage_records: "usage_records",
  invoices: "invoices",
  payments: "payments",
  support_tickets: "support_tickets",
  support_replies: "support_replies",
  notifications: "notifications",
  audit_logs: "audit_logs",
} as const;
export type TenantEntity = keyof typeof TENANT_COLLECTIONS;

export interface TenantDocs {
  organization_members: MemberDoc;
  organization_settings: OrganizationSettingsDoc;
  greeting_settings: GreetingSettingsDoc;
  call_provider_accounts: CallProviderDoc;
  whatsapp_provider_accounts: WhatsappProviderDoc;
  phone_numbers: PhoneNumberDoc;
  call_workflows: WorkflowDoc;
  calls: CallDoc;
  call_events: CallEventDoc;
  enquiries: EnquiryDoc;
  consent_records: ConsentDoc;
  whatsapp_templates: TemplateDoc;
  whatsapp_messages: MessageDoc;
  subscriptions: SubscriptionDoc;
  usage_records: UsageDoc;
  invoices: InvoiceDoc;
  payments: PaymentDoc;
  support_tickets: TicketDoc;
  support_replies: ReplyDoc;
  notifications: NotificationDoc;
  audit_logs: AuditDoc;
}

/** System collections: identity, sessions, tokens. Not tenant-scoped; used only by lib/auth and lib/db. */
export const SYSTEM_COLLECTIONS = {
  users: "users",
  organizations: "organizations",
  sessions: "workspace_sessions",
  authTokens: "workspace_auth_tokens",
  credentials: "integration_credentials",
  counters: "counters",
} as const;

// =============================================================================
// Validators and indexes
// =============================================================================

const oid = { bsonType: "objectId" };
const oidOrNull = { bsonType: ["objectId", "null"] };
const date = { bsonType: "date" };
const dateOrNull = { bsonType: ["date", "null"] };
const bool = { bsonType: "bool" };
const str = (max: number, min = 0) => ({ bsonType: "string", minLength: min, maxLength: max });
const strOrNull = (max: number) => ({ bsonType: ["string", "null"], maxLength: max });
const ymd = { bsonType: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
const ymdOrNull = { bsonType: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
const num = { bsonType: ["int", "long", "double", "decimal"] };
const integration = { enum: ["not_connected", "demo_only", "configured", "error", "live"] };

function tenantSchema(required: string[], properties: Document, extra: Document = {}): Document {
  return {
    bsonType: "object",
    required: ["organizationId", ...required],
    properties: { organizationId: oid, ...properties },
    ...extra,
  };
}

/** A demo account / sample number can never be live (was a CHECK constraint). */
const notLiveWhen = (flag: string) => ({ $nor: [{ [flag]: true, status: "live" }] });

interface Definition {
  name: string;
  schema?: Document;
  /** Extra query-operator validator, combined with $jsonSchema. */
  query?: Document;
  indexes: IndexDescription[];
  /** Owned by Phase 1: create indexes only, never replace its validator. */
  shared?: boolean;
}

const byOrg = (...more: [string, 1 | -1][]): IndexDescription => ({
  key: Object.fromEntries([["organizationId", 1], ...more]),
  name: ["organizationId", ...more.map(([k]) => k)].join("_"),
});

const DEFINITIONS: Definition[] = [
  {
    name: SYSTEM_COLLECTIONS.users,
    shared: true,
    indexes: [{ key: { email: 1 }, name: "email_unique", unique: true }],
  },
  {
    name: SYSTEM_COLLECTIONS.organizations,
    schema: {
      bsonType: "object",
      required: ["name", "slug", "isSample", "createdAt", "updatedAt"],
      properties: { name: str(200, 1), slug: { bsonType: "string", pattern: "^[a-z0-9][a-z0-9-]{1,63}$" }, isSample: bool },
    },
    indexes: [{ key: { slug: 1 }, name: "slug_unique", unique: true }],
  },
  {
    name: SYSTEM_COLLECTIONS.sessions,
    schema: { bsonType: "object", required: ["tokenHash", "userId", "createdAt", "expiresAt"], properties: { tokenHash: str(128, 64), userId: oid } },
    indexes: [
      { key: { tokenHash: 1 }, name: "tokenHash_unique", unique: true },
      { key: { userId: 1 }, name: "userId" },
      { key: { expiresAt: 1 }, name: "expiresAt_ttl", expireAfterSeconds: 0 },
    ],
  },
  {
    name: SYSTEM_COLLECTIONS.authTokens,
    schema: {
      bsonType: "object",
      required: ["tokenHash", "userId", "purpose", "createdAt", "expiresAt", "usedAt"],
      properties: { tokenHash: str(128, 64), userId: oid, purpose: { enum: ["verify_email", "reset_password", "invite"] }, usedAt: dateOrNull },
    },
    indexes: [
      { key: { tokenHash: 1 }, name: "tokenHash_unique", unique: true },
      { key: { userId: 1, purpose: 1 }, name: "userId_purpose" },
      { key: { expiresAt: 1 }, name: "expiresAt_ttl", expireAfterSeconds: 0 },
    ],
  },
  {
    name: SYSTEM_COLLECTIONS.credentials,
    schema: tenantSchema(["providerKind", "providerAccountId", "secretName", "secretCiphertext"], { providerAccountId: oid }),
    indexes: [{ key: { providerAccountId: 1, secretName: 1 }, name: "account_secret_unique", unique: true }],
  },
  { name: SYSTEM_COLLECTIONS.counters, indexes: [] },
  {
    name: "organization_members",
    schema: tenantSchema(["userId", "role", "status", "permissions"], {
      userId: oid,
      role: { enum: ["client_admin", "client_staff"] },
      status: { enum: ["invited", "active", "inactive"] },
      permissions: {
        bsonType: "array",
        items: {
          enum: ["view_calls", "manage_calls", "view_enquiries", "manage_enquiries", "view_whatsapp", "manage_whatsapp", "view_reports", "manage_team", "manage_workflows", "manage_integrations", "manage_billing"],
        },
      },
      jobTitle: strOrNull(80),
      invitedBy: oidOrNull,
      lastActiveAt: dateOrNull,
    }),
    indexes: [
      { key: { organizationId: 1, userId: 1 }, name: "organizationId_userId_unique", unique: true },
      { key: { userId: 1, status: 1 }, name: "userId_status" },
    ],
  },
  {
    name: "organization_settings",
    schema: tenantSchema(["timezone", "workingDays", "openingTime", "closingTime"], {
      businessEmail: strOrNull(254),
      website: { bsonType: ["string", "null"], pattern: "^https?://" },
      timezone: str(64, 1),
      workingDays: { bsonType: "array", items: { bsonType: "int", minimum: 1, maximum: 7 } },
      openingTime: { bsonType: "string", pattern: "^\\d{2}:\\d{2}$" },
      closingTime: { bsonType: "string", pattern: "^\\d{2}:\\d{2}$" },
    }),
    indexes: [{ key: { organizationId: 1 }, name: "organizationId_unique", unique: true }],
  },
  {
    name: "greeting_settings",
    schema: tenantSchema(["language", "voiceGender", "voiceStyle", "speakingRate"], {
      voiceGender: { enum: ["female", "male", "neutral"] },
      voiceStyle: { enum: ["warm", "professional", "energetic", "calm"] },
      speakingRate: { ...num, minimum: 0.5, maximum: 1.5 },
    }),
    indexes: [{ key: { organizationId: 1 }, name: "organizationId_unique", unique: true }],
  },
  {
    name: "call_provider_accounts",
    schema: tenantSchema(["provider", "displayName", "status", "isDemo"], { displayName: str(120, 1), status: integration, isDemo: bool }),
    query: notLiveWhen("isDemo"),
    indexes: [byOrg()],
  },
  {
    name: "whatsapp_provider_accounts",
    schema: tenantSchema(["provider", "displayName", "status", "isDemo"], { displayName: str(120, 1), status: integration, isDemo: bool }),
    query: notLiveWhen("isDemo"),
    indexes: [byOrg()],
  },
  {
    name: "phone_numbers",
    schema: tenantSchema(["e164", "label", "isPrimary", "status", "isSample"], {
      e164: { bsonType: "string", pattern: "^\\+[1-9][0-9]{6,14}$" },
      label: str(80, 1),
      status: integration,
      callProviderAccountId: oidOrNull,
    }),
    query: notLiveWhen("isSample"),
    indexes: [{ key: { e164: 1 }, name: "e164_unique", unique: true }, byOrg()],
  },
  {
    name: "call_workflows",
    schema: tenantSchema(["name", "isActive", "priority", "config"], {
      name: str(120, 1),
      description: str(500),
      priority: { ...num, minimum: 1, maximum: 1000 },
      phoneNumberId: oidOrNull,
      config: { bsonType: "object" },
    }),
    indexes: [byOrg(["priority", 1])],
  },
  {
    name: "calls",
    schema: tenantSchema(["callerNumber", "status", "startedAt", "durationSeconds"], {
      callerNumber: str(40),
      callerName: strOrNull(120),
      status: { enum: ["answered", "missed", "busy", "failed", "in_progress"] },
      startedAt: date,
      durationSeconds: { ...num, minimum: 0 },
      assignedTo: oidOrNull,
      notes: strOrNull(4000),
    }),
    indexes: [byOrg(["startedAt", -1]), byOrg(["assignedTo", 1], ["startedAt", -1]), byOrg(["status", 1])],
  },
  {
    name: "call_events",
    schema: tenantSchema(["callId", "eventType", "label", "occurredAt"], { callId: oid }),
    indexes: [byOrg(["callId", 1], ["occurredAt", 1])],
  },
  {
    name: "enquiries",
    schema: tenantSchema(["customerName", "source", "status", "createdAt"], {
      callId: oidOrNull,
      customerName: str(120, 1),
      email: { bsonType: ["string", "null"], pattern: "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$" },
      source: { enum: ["missed_call", "answered_call", "whatsapp", "website", "walk_in", "other"] },
      status: { enum: ["new", "contacted", "in_progress", "converted", "closed"] },
      assignedTo: oidOrNull,
      notes: strOrNull(4000),
      followUpDate: ymdOrNull,
    }),
    indexes: [byOrg(["createdAt", -1]), byOrg(["assignedTo", 1], ["createdAt", -1]), byOrg(["callId", 1])],
  },
  {
    name: "consent_records",
    schema: tenantSchema(["customerNumber", "channel", "status", "capturedVia", "capturedAt"], {
      callId: oidOrNull,
      enquiryId: oidOrNull,
      status: { enum: ["granted", "declined", "withdrawn"] },
    }),
    indexes: [byOrg(["capturedAt", -1]), byOrg(["callId", 1])],
  },
  {
    name: "whatsapp_templates",
    schema: tenantSchema(["name", "category", "language", "body", "variables", "status"], {
      name: { bsonType: "string", pattern: "^[a-z0-9_]{1,64}$" },
      category: { enum: ["utility", "marketing", "authentication"] },
      body: str(1024, 1),
      header: strOrNull(60),
      footer: strOrNull(60),
      variables: { bsonType: "array", items: { bsonType: "string" } },
      status: { enum: ["draft", "submitted", "approved", "rejected", "paused"] },
    }),
    indexes: [{ key: { organizationId: 1, name: 1, language: 1 }, name: "organizationId_name_language_unique", unique: true }],
  },
  {
    name: "whatsapp_messages",
    schema: tenantSchema(["customerNumber", "direction", "content", "status", "createdAt"], {
      direction: { enum: ["outbound", "inbound"] },
      content: str(4096),
      status: { enum: ["pending", "sent", "delivered", "failed"] },
      callId: oidOrNull,
      enquiryId: oidOrNull,
      templateId: oidOrNull,
    }),
    indexes: [byOrg(["createdAt", -1]), byOrg(["callId", 1]), byOrg(["enquiryId", 1])],
  },
  {
    name: "subscriptions",
    schema: tenantSchema(["planId", "planName", "status", "callMinutesAllowance", "whatsappMessageAllowance", "teamMemberLimit", "currentPeriodStart", "currentPeriodEnd"], {
      status: { enum: ["trialing", "active", "past_due", "canceled"] },
      currentPeriodStart: ymd,
      currentPeriodEnd: ymd,
      teamMemberLimit: { ...num, minimum: 1 },
    }),
    indexes: [{ key: { organizationId: 1 }, name: "organizationId_unique", unique: true }],
  },
  {
    name: "usage_records",
    schema: tenantSchema(["metric", "quantity", "recordedFor"], { metric: { enum: ["call_minutes", "whatsapp_messages"] }, quantity: { ...num, minimum: 0 }, recordedFor: ymd }),
    indexes: [byOrg(["recordedFor", 1])],
  },
  {
    name: "invoices",
    schema: tenantSchema(["invoiceNumber", "periodStart", "periodEnd", "amount", "status", "issuedAt"], { periodStart: ymd, periodEnd: ymd, status: { enum: ["draft", "open", "paid", "void", "uncollectible"] } }),
    indexes: [{ key: { invoiceNumber: 1 }, name: "invoiceNumber_unique", unique: true }, byOrg(["issuedAt", -1])],
  },
  {
    name: "payments",
    schema: tenantSchema(["amount", "status", "paidAt"], { invoiceId: oidOrNull, status: { enum: ["succeeded", "failed", "pending", "refunded"] }, methodLabel: strOrNull(60) }),
    indexes: [byOrg(["paidAt", -1])],
  },
  {
    name: "support_tickets",
    schema: tenantSchema(["number", "subject", "description", "category", "priority", "status"], {
      subject: str(160, 3),
      description: str(5000, 1),
      category: { enum: ["general", "billing", "technical", "integrations", "account"] },
      priority: { enum: ["low", "normal", "high", "urgent"] },
      status: { enum: ["open", "in_progress", "awaiting_customer", "resolved", "closed"] },
    }),
    indexes: [{ key: { number: 1 }, name: "number_unique", unique: true }, byOrg(["updatedAt", -1])],
  },
  {
    name: "support_replies",
    schema: tenantSchema(["ticketId", "authorType", "body", "createdAt"], { ticketId: oid, authorType: { enum: ["customer", "support"] }, body: str(5000, 1), authorName: str(120) }),
    indexes: [byOrg(["ticketId", 1], ["createdAt", 1])],
  },
  {
    name: "notifications",
    schema: tenantSchema(["userId", "title", "createdAt"], { userId: oid, title: str(160), body: str(1000), link: { bsonType: ["string", "null"], pattern: "^/app/" } }),
    indexes: [byOrg(["userId", 1], ["createdAt", -1])],
  },
  {
    name: "audit_logs",
    schema: tenantSchema(["action", "entityType", "summary", "createdAt"], { action: str(80), entityType: str(60), summary: str(300), actorId: oidOrNull }),
    indexes: [byOrg(["createdAt", -1]), byOrg(["actorId", 1], ["createdAt", -1])],
  },
];

/**
 * Idempotently creates collections with validators and indexes. Safe to run on
 * every cold start; existing collections get their validator updated.
 */
export async function ensureSchema(db: Db): Promise<void> {
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const def of DEFINITIONS) {
    const validator: Document | undefined =
      def.shared || (!def.schema && !def.query)
        ? undefined
        : def.query
          ? { $and: [{ $jsonSchema: def.schema ?? { bsonType: "object" } }, def.query] }
          : { $jsonSchema: def.schema };
    const opts = validator ? { validator, validationLevel: "strict" as const, validationAction: "error" as const } : {};
    if (!existing.has(def.name)) {
      try {
        await db.createCollection(def.name, opts);
      } catch (error) {
        if ((error as { code?: number }).code !== 48) throw error; // NamespaceExists: created concurrently
        if (validator) await db.command({ collMod: def.name, ...opts });
      }
    } else if (validator) {
      await db.command({ collMod: def.name, ...opts });
    }
    if (def.indexes.length) await db.collection(def.name).createIndexes(def.indexes);
  }
}
