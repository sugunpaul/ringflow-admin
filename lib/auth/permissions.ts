/**
 * Staff permissions. Mirrors app_private.all_permissions() and
 * app_private.sensitive_permissions() in the database, which is where they
 * are actually enforced. The UI uses this file only to decide what to show.
 */

export const PERMISSIONS = [
  { key: "view_calls", label: "View calls", description: "See calls assigned to them.", group: "Calls", sensitive: false },
  { key: "manage_calls", label: "Manage calls", description: "Add notes and caller names on their calls.", group: "Calls", sensitive: false },
  { key: "view_enquiries", label: "View enquiries", description: "See enquiries assigned to them.", group: "Enquiries", sensitive: false },
  { key: "manage_enquiries", label: "Manage enquiries", description: "Update status, notes and follow-ups on their enquiries.", group: "Enquiries", sensitive: false },
  { key: "view_whatsapp", label: "View WhatsApp", description: "See WhatsApp conversations on their calls and enquiries.", group: "WhatsApp", sensitive: false },
  { key: "manage_whatsapp", label: "Manage WhatsApp", description: "Create and edit WhatsApp templates.", group: "WhatsApp", sensitive: false },
  { key: "view_reports", label: "View reports", description: "See organization-wide reports.", group: "Reports", sensitive: false },
  { key: "manage_team", label: "Manage team", description: "Invite staff and change non-sensitive permissions.", group: "Administration", sensitive: true },
  { key: "manage_workflows", label: "Manage workflows", description: "Edit call automation and greetings.", group: "Administration", sensitive: true },
  { key: "manage_integrations", label: "Manage integrations", description: "See and edit call and WhatsApp providers.", group: "Administration", sensitive: true },
  { key: "manage_billing", label: "Manage billing", description: "See the subscription, invoices and payments.", group: "Administration", sensitive: true },
] as const;

export type Permission = (typeof PERMISSIONS)[number]["key"];
export type MemberRole = "client_admin" | "client_staff";

export const ALL_PERMISSIONS: readonly Permission[] = PERMISSIONS.map((p) => p.key);
export const SENSITIVE_PERMISSIONS: readonly Permission[] = PERMISSIONS.filter((p) => p.sensitive).map((p) => p.key);
/** Matches the column default on organization_members.permissions. */
export const DEFAULT_STAFF_PERMISSIONS: readonly Permission[] = ["view_calls", "view_enquiries", "manage_enquiries", "view_whatsapp"];

export function isPermission(value: string): value is Permission {
  return (ALL_PERMISSIONS as readonly string[]).includes(value);
}

export interface MemberAccess {
  role: MemberRole;
  permissions: readonly Permission[];
}

/** Admins hold every permission; staff hold the ones on their membership. */
export function can(member: MemberAccess, permission: Permission): boolean {
  return member.role === "client_admin" || member.permissions.includes(permission);
}

export function canAny(member: MemberAccess, permissions: readonly Permission[]): boolean {
  return permissions.some((p) => can(member, p));
}

export const ROLE_LABELS: Record<MemberRole, string> = {
  client_admin: "Client Admin",
  client_staff: "Staff",
};
