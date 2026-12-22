import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Lock } from "lucide-react";
import { updateMember } from "@/app/actions/team";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, DetailList } from "@/components/ui/card";
import { Field, FormAlert, Input, Select } from "@/components/ui/form";
import { AccessDenied, EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { SubmitButton } from "@/components/ui/submit-button";
import { ActionForm, FieldError } from "@/components/workspace/action-form";
import { PermissionPicker } from "@/components/workspace/permission-picker";
import { ALL_PERMISSIONS, PERMISSIONS, ROLE_LABELS, SENSITIVE_PERMISSIONS } from "@/lib/auth/permissions";
import { hasPermission, isAdmin, requireWorkspace } from "@/lib/auth/workspace";
import { getOrgTimezone, idParam } from "@/lib/data/common";
import { getMemberActivity, listTeam } from "@/lib/data/team";
import { formatDateTime, formatRelative } from "@/lib/dates";
import { titleCase } from "@/lib/utils";

export const metadata: Metadata = { title: "Team member" };

export default function Page({ params }: PageProps<"/app/team/[memberId]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <Member params={params} />
    </Suspense>
  );
}

async function Member({ params }: { params: Promise<{ memberId: string }> }) {
  const ws = await requireWorkspace();
  if (!hasPermission(ws, "manage_team")) return <AccessDenied permission="Manage team" />;
  const id = idParam((await params).memberId);
  if (!id) notFound();

  let member: Awaited<ReturnType<typeof listTeam>>[number] | undefined;
  let activity: Awaited<ReturnType<typeof getMemberActivity>>;
  let tz: string;
  try {
    const [team, zone] = await Promise.all([listTeam(ws), getOrgTimezone(ws)]);
    member = team.find((m) => m.id === id);
    tz = zone;
    activity = member ? await getMemberActivity(ws, member.userId) : [];
  } catch (error) {
    console.error("[member]", error);
    return <ErrorState />;
  }
  if (!member) notFound();

  const admin = isAdmin(ws);
  const self = member.userId === ws.user.id;
  const editable = !self && (admin || member.role !== "client_admin");
  const grantable = admin ? ALL_PERMISSIONS : ws.member.permissions.filter((p) => !SENSITIVE_PERMISSIONS.includes(p));

  return (
    <>
      <Link href="/app/team" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-navy/65 hover:text-navy">
        <ArrowLeft aria-hidden className="size-4" /> Team Members
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{member.name}</h1>
        <Badge tone={member.role === "client_admin" ? "info" : "neutral"} icon={null}>{ROLE_LABELS[member.role]}</Badge>
        <StatusBadge kind="member" status={member.status} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-6">
          {editable ? (
            <Card>
              <CardHeader title="Role and permissions" />
              <CardBody>
                <ActionForm action={updateMember} className="space-y-5">
                  <input type="hidden" name="memberId" value={member.id} />
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field id="role" label="Role">
                      <Select
                        id="role"
                        defaultValue={member.role}
                        options={admin ? [{ value: "client_staff", label: "Staff" }, { value: "client_admin", label: "Client Admin" }] : [{ value: "client_staff", label: "Staff" }]}
                      />
                    </Field>
                    <Field id="status" label="Membership">
                      <Select
                        id="status"
                        defaultValue={member.status}
                        options={[
                          ...(member.status === "invited" ? [{ value: "invited", label: "Invitation pending" }] : []),
                          { value: "active", label: "Active" },
                          { value: "inactive", label: "Deactivated (no access)" },
                        ]}
                      />
                    </Field>
                    <Field id="jobTitle" label="Job title" optional>
                      <Input id="jobTitle" defaultValue={member.jobTitle ?? ""} maxLength={80} />
                      <FieldError name="jobTitle" />
                    </Field>
                  </div>
                  {member.role === "client_admin" ? (
                    <FormAlert tone="info">Client Admins hold every permission. Change the role to Staff to choose permissions.</FormAlert>
                  ) : null}
                  <PermissionPicker selected={member.permissions} grantable={grantable} />
                  <SubmitButton>Save changes</SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          ) : (
            <Card>
              <EmptyState
                icon={Lock}
                title={self ? "You can't change your own access" : "Only Client Admins can manage Client Admins"}
                description={self ? "Ask another Client Admin if your role or permissions need to change." : undefined}
              />
            </Card>
          )}

          <Card>
            <CardHeader title="Staff activity" description="Sign-ins and changes made by this person." />
            {activity.length ? (
              <ul className="divide-y divide-line">
                {activity.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-2.5 text-sm">
                    <span>
                      {a.summary}
                      {a.details?.changed?.length ? <span className="text-xs text-navy/55"> ({a.details.changed.map(titleCase).join(", ")})</span> : null}
                    </span>
                    <span className="text-xs text-navy/50">{formatDateTime(a.created_at, tz)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No activity yet" />
            )}
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader title="Details" />
          <CardBody>
            <DetailList
              items={[
                { label: "Email", value: member.email },
                { label: "Job title", value: member.jobTitle ?? "—" },
                { label: "Joined", value: formatDateTime(member.createdAt, tz) },
                { label: "Last active", value: formatRelative(member.lastActiveAt) },
                {
                  label: "Permissions",
                  value:
                    member.role === "client_admin"
                      ? "All"
                      : PERMISSIONS.filter((p) => member.permissions.includes(p.key)).map((p) => p.label).join(", ") || "None",
                },
              ]}
            />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
