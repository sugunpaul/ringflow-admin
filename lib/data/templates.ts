import "server-only";

import { tenantDb, type Workspace } from "@/lib/auth/workspace";
import { oid } from "@/lib/db/ids";
import type { TemplateDoc } from "@/lib/db/schema";

export interface TemplateRow {
  id: string;
  name: string;
  category: TemplateDoc["category"];
  language: string;
  header: string | null;
  body: string;
  footer: string | null;
  variables: string[];
  status: TemplateDoc["status"];
  is_sample: boolean;
}

const toTemplate = (d: TemplateDoc): TemplateRow => ({
  id: d._id.toHexString(),
  name: d.name,
  category: d.category,
  language: d.language,
  header: d.header,
  body: d.body,
  footer: d.footer,
  variables: d.variables,
  status: d.status,
  is_sample: d.isSample,
});

/** view_whatsapp or manage_whatsapp (tenant layer). */
export async function listTemplates(ws: Workspace): Promise<TemplateRow[]> {
  const t = await tenantDb(ws);
  return (await t.find("whatsapp_templates", {}, { sort: { name: 1 } })).map(toTemplate);
}

export async function getTemplate(ws: Workspace, id: string): Promise<TemplateRow | null> {
  const t = await tenantDb(ws);
  const _id = oid(id);
  const doc = _id ? await t.findOne("whatsapp_templates", { _id }) : null;
  return doc ? toTemplate(doc) : null;
}
