import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MessagesSquare, Plus } from "lucide-react";
import { Badge, SampleBadge, StatusBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { AccessDenied, EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { SampleDataBanner } from "@/components/workspace/sample-data-banner";
import { TemplateBubble } from "@/components/workspace/template-preview";
import { canAny } from "@/lib/auth/permissions";
import { hasPermission, requireWorkspace } from "@/lib/auth/workspace";
import { listTemplates, type TemplateRow } from "@/lib/data/templates";
import { titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "WhatsApp Templates" };

export default function Page() {
  return (
    <Suspense fallback={<PageLoading label="Loading templates…" />}>
      <Templates />
    </Suspense>
  );
}

async function Templates() {
  const ws = await requireWorkspace();
  if (!canAny(ws.member, ["view_whatsapp", "manage_whatsapp"])) return <AccessDenied permission="View WhatsApp" />;
  const canManage = hasPermission(ws, "manage_whatsapp");
  let data: TemplateRow[];
  try {
    data = await listTemplates(ws);
  } catch (error) {
    console.error("[templates]", error instanceof Error ? error.message : error);
    return <ErrorState />;
  }
  return (
    <>
      <PageHeader
        title="WhatsApp Templates"
        description="Pre-approved messages RingFlow sends to callers. WhatsApp requires templates for messages a business starts."
        actions={
          canManage ? (
            <ButtonLink href="/app/whatsapp-templates/new">
              <Plus aria-hidden className="size-4" /> New template
            </ButtonLink>
          ) : null
        }
      />
      {ws.org.isSample ? <SampleDataBanner /> : null}
      {!data.length ? (
        <Card>
          <EmptyState icon={MessagesSquare} title="No templates yet" description="Create a template for your missed-call follow-up." />
        </Card>
      ) : (
        <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {data.map((t) => (
            <li key={t.id}>
              <Card as="article" className="flex h-full flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
                  <code className="truncate text-sm font-semibold">{t.name}</code>
                  <StatusBadge kind="template" status={t.status} />
                </div>
                <div className="flex-1 p-4">
                  <TemplateBubble content={t} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-xs text-navy/60">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="neutral" icon={null}>{titleCase(t.category)}</Badge>
                    <span>{t.language}</span>
                    <span>· {t.variables.length} variable{t.variables.length === 1 ? "" : "s"}</span>
                    {t.is_sample ? <SampleBadge /> : null}
                  </span>
                  {canManage ? (
                    <Link href={`/app/whatsapp-templates/${t.id}`} className="font-semibold text-teal-700 hover:underline">
                      Edit
                    </Link>
                  ) : null}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
