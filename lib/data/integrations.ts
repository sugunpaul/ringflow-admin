import "server-only";

import { tenantDb, type Workspace } from "@/lib/auth/workspace";
import type { CallProviderDoc, WhatsappProviderDoc } from "@/lib/db/schema";

export interface ProviderRow {
  id: string;
  provider: string;
  display_name: string;
  status: string;
  config_complete: boolean;
  health: string;
  is_demo: boolean;
  last_checked_at: string | null;
  updated_at: string;
  business_display_name?: string | null;
  sender_number?: string | null;
}

/**
 * Displayable fields only. Credentials live in a separate collection that
 * tenant code never reads, and `publicConfig` is not sent to the page.
 */
const toProvider = (p: CallProviderDoc | WhatsappProviderDoc): ProviderRow => ({
  id: p._id.toHexString(),
  provider: p.provider,
  display_name: p.displayName,
  status: p.status,
  config_complete: p.configComplete,
  health: p.health,
  is_demo: p.isDemo,
  last_checked_at: p.lastCheckedAt?.toISOString() ?? null,
  updated_at: p.updatedAt.toISOString(),
  ...("senderNumber" in p ? { business_display_name: p.businessDisplayName, sender_number: p.senderNumber } : {}),
});

/** manage_integrations (tenant layer). */
export async function getIntegrations(ws: Workspace) {
  const t = await tenantDb(ws);
  const [call, wa, numbers] = await Promise.all([
    t.find("call_provider_accounts"),
    t.find("whatsapp_provider_accounts"),
    t.find("phone_numbers", {}, { sort: { isPrimary: -1, label: 1 } }),
  ]);
  const providerName = new Map(call.map((c) => [c._id.toHexString(), c.displayName]));
  return {
    call: call.map(toProvider),
    whatsapp: wa.map(toProvider),
    numbers: numbers.map((n) => ({
      id: n._id.toHexString(),
      e164: n.e164,
      label: n.label,
      is_primary: n.isPrimary,
      status: n.status,
      is_sample: n.isSample,
      updated_at: n.updatedAt.toISOString(),
      call_provider_accounts: n.callProviderAccountId && providerName.has(n.callProviderAccountId.toHexString())
        ? { display_name: providerName.get(n.callProviderAccountId.toHexString())! }
        : null,
    })),
  };
}
