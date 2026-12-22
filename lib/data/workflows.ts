import "server-only";

import { tenantDb, type Workspace } from "@/lib/auth/workspace";
import { oid, toRow } from "@/lib/db/ids";
import type { WorkflowDoc } from "@/lib/db/schema";
import type { TenantDb } from "@/lib/db/tenant";
import { normalizeConfig, type WorkflowConfig } from "@/lib/validation/workflow";

export interface WorkflowRow {
  id: string;
  name: string;
  description: string;
  is_active: boolean;
  priority: number;
  phone_number_id: string | null;
  config: WorkflowConfig;
  is_sample: boolean;
  updated_at: string;
  phone_numbers: { label: string; e164: string } | null;
}

async function toRows(t: TenantDb, docs: WorkflowDoc[]): Promise<WorkflowRow[]> {
  const numbers = await t.find("phone_numbers", { _id: { $in: docs.flatMap((d) => (d.phoneNumberId ? [d.phoneNumberId] : [])) } }, { projection: { label: 1, e164: 1 } });
  const byId = new Map(numbers.map((n) => [n._id.toHexString(), { label: n.label, e164: n.e164 }]));
  return docs.map((d) => ({
    ...toRow<Omit<WorkflowRow, "config" | "phone_numbers">>({ ...d, config: undefined }),
    config: normalizeConfig(d.config),
    phone_numbers: (d.phoneNumberId && byId.get(d.phoneNumberId.toHexString())) || null,
  }));
}

/** manage_workflows only (enforced by the tenant layer). */
export async function listWorkflows(ws: Workspace): Promise<WorkflowRow[]> {
  const t = await tenantDb(ws);
  return toRows(t, await t.find("call_workflows", {}, { sort: { priority: 1 } }));
}

export async function getWorkflow(ws: Workspace, id: string): Promise<WorkflowRow | null> {
  const t = await tenantDb(ws);
  const _id = oid(id);
  const doc = _id ? await t.findOne("call_workflows", { _id }) : null;
  return doc ? (await toRows(t, [doc]))[0]! : null;
}

/** Choices for the workflow form: business numbers and templates. */
export async function getWorkflowOptions(ws: Workspace) {
  const t = await tenantDb(ws);
  const [numbers, templates] = await Promise.all([
    t.find("phone_numbers", {}, { sort: { isPrimary: -1 } }),
    t.find("whatsapp_templates", {}, { sort: { name: 1 } }),
  ]);
  return {
    numbers: numbers.map((n) => ({ id: n._id.toHexString(), label: n.label, e164: n.e164 })),
    templates: templates.map((x) => ({ name: x.name, status: x.status })),
  };
}
