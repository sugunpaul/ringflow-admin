import { canAny, type MemberAccess, type Permission } from "@/lib/auth/permissions";

export interface NavItem {
  key: string;
  href: string;
  label: string;
  /** Visible to members holding any of these. Omitted: every member. */
  anyOf?: readonly Permission[];
  adminOnly?: boolean;
}

/** Sidebar order from the specification. Icons are mapped in the client sidebar. */
export const NAV_ITEMS: readonly NavItem[] = [
  { key: "dashboard", href: "/app/dashboard", label: "Dashboard" },
  { key: "calls", href: "/app/calls", label: "Calls", anyOf: ["view_calls"] },
  { key: "enquiries", href: "/app/enquiries", label: "Enquiries", anyOf: ["view_enquiries"] },
  { key: "whatsapp", href: "/app/whatsapp", label: "WhatsApp Messages", anyOf: ["view_whatsapp"] },
  { key: "call-automation", href: "/app/call-automation", label: "Call Automation", anyOf: ["manage_workflows"] },
  { key: "greeting-settings", href: "/app/greeting-settings", label: "Greeting Settings", anyOf: ["manage_workflows"] },
  { key: "whatsapp-templates", href: "/app/whatsapp-templates", label: "WhatsApp Templates", anyOf: ["view_whatsapp", "manage_whatsapp"] },
  { key: "integrations", href: "/app/integrations", label: "Integrations", anyOf: ["manage_integrations"] },
  { key: "team", href: "/app/team", label: "Team Members", anyOf: ["manage_team"] },
  { key: "reports", href: "/app/reports", label: "Reports", anyOf: ["view_reports"] },
  { key: "billing", href: "/app/billing", label: "Billing", anyOf: ["manage_billing"] },
  { key: "support", href: "/app/support", label: "Support" },
  { key: "business-settings", href: "/app/business-settings", label: "Business Settings", adminOnly: true },
];

export function visibleNav(member: MemberAccess): NavItem[] {
  return NAV_ITEMS.filter((item) => {
    if (item.adminOnly) return member.role === "client_admin";
    return !item.anyOf || canAny(member, item.anyOf);
  });
}
