import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { UserPlus } from "lucide-react";
import { inviteMember } from "@/app/actions/team";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import { AccessDenied, EmptyState, ErrorState, PageLoading } from "@/components/ui/states";
import { SubmitButton } from "@/components/ui/submit-button";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ActionForm, FieldError } from "@/components/workspace/action-form";
import { PermissionPicker } from "@/components/workspace/permission-picker";
import { SampleDataBanner } from "@/components/workspace/sample-data-banner";
import { ALL_PERMISSIONS, DEFAULT_STAFF_PERMISSIONS, ROLE_LABELS, SENSITIVE_PERMISSIONS } from "@/lib/auth/permissions";
import { hasPermission, isAdmin, requireWorkspace } from "@/lib/auth/workspace";
import { getOrgTimezone } from "@/lib/data/common";
import { getRecentTeamActivity, listTeam } from "@/lib/data/team";
import { formatDateTime, formatRelative } from "@/lib/dates";
import { initials } from "@/lib/utils";

export const metadata: Metadata = { title: "Team Members" };

export default function Page() {
  return (
    <Suspense fallback={<PageLoading label="Loading your team…" />}>
      <Team />
    </Suspense>
  );
}

async function Team() {
  const ws = await requireWorkspace();
  if (!hasPermission(ws, "manage_team")) return <AccessDenied permission="Manage team" />;
  const admin = isAdmin(ws);
  let members: Awaited<ReturnType<typeof listTeam>>;
  let activity: Awaited<ReturnType<typeof getRecentTeamActivity>>;
  let tz: string;
  try {
    [members, activity, tz] = await Promise.all([listTeam(ws), getRecentTeamActivity(ws), getOrgTimezone(ws)]);
  } catch (error) {
    console.error("[team]", error);
    return <ErrorState />;
  }
  const names = new Map(members.map((m) => [m.userId, m.name]));
  const grantable = admin ? ALL_PERMISSIONS : ws.member.permissions.filter((p) => !SENSITIVE_PERMISSIONS.includes(p));

  return (
    <>
      <PageHeader title="Team Members" description="Invite staff, choose what they can see and do, and review their activity." />
      {ws.org.isSample ? <SampleDataBanner /> : null}

      <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
        <div className="space-y-6">
          <Card>
            <CardHeader title={`${members.length} member${members.length === 1 ? "" : "s"}`} />
            {members.length === 0 ? (
              <EmptyState title="No team members" />
            ) : (
              <Table caption="Team members">
                <THead>
                  <Th>Name</Th>
                  <Th>Role</Th>
                  <Th>Status</Th>
                  <Th>Permissions</Th>
                  <Th>Last active</Th>
                  <Th><span className="sr-only">Actions</span></Th>
                </THead>
                <TBody>
                  {members.map((m) => {
                    const self = m.userId === ws.user.id;
                    const editable = !self && (admin || m.role !== "client_admin");
                    return (
                      <tr key={m.id} className="hover:bg-navy-50/50">
                        <Td>
                          <div className="flex items-center gap-3">
                            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-navy-100 text-xs font-bold">{initials(m.name)}</span>
                            <span className="min-w-0">
                              <span className="block font-medium">
                                {m.name} {self ? <span className="text-xs font-normal text-navy/50">(you)</span> : null}
                              </span>
                              <span className="block truncate text-xs text-navy/55">{m.email}{m.jobTitle ? ` · ${m.jobTitle}` : ""}</span>
                            </span>
                          </div>
                        </Td>
                        <Td>
                          <Badge tone={m.role === "client_admin" ? "info" : "neutral"} icon={null}>{ROLE_LABELS[m.role]}</Badge>
                        </Td>
                        <Td><StatusBadge kind="member" status={m.status} /></Td>
                        <Td className="text-xs text-navy/65">
                          {m.role === "client_admin" ? "All permissions" : `${m.permissions.length} of ${ALL_PERMISSIONS.length}`}
                          {m.role !== "client_admin" && m.permissions.some((p) => SENSITIVE_PERMISSIONS.includes(p as never)) ? (
                            <span className="ml-1 font-semibold text-amber-800">· sensitive</span>
                          ) : null}
                        </Td>
                        <Td className="text-xs whitespace-nowrap text-navy/65">{m.status === "invited" ? "Invitation pending" : formatRelative(m.lastActiveAt)}</Td>
                        <Td className="text-right">
                          {editable ? (
                            <Link href={`/app/team/${m.id}`} className="text-sm font-semibold text-teal-700 hover:underline">
                              Manage
                            </Link>
                          ) : (
                            <Link href={`/app/team/${m.id}`} className="text-sm font-medium text-navy/55 hover:underline">
                              Activity
                            </Link>
                          )}
                        </Td>
                      </tr>
                    );
                  })}
                </TBody>
              </Table>
            )}
          </Card>

          <Card>
            <CardHeader title="Recent team activity" />
            {activity.length ? (
              <ul className="divide-y divide-line">
                {activity.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-2.5 text-sm">
                    <span>
                      <span className="font-medium">{a.actor_id ? (names.get(a.actor_id) ?? "Former member") : "System"}</span>{" "}
                      <span className="text-navy/65">{a.summary}</span>
                    </span>
                    <span className="text-xs text-navy/50">{formatDateTime(a.created_at, tz)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No activity yet" description="Sign-ins and changes made by your team will appear here." />
            )}
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <UserPlus aria-hidden className="size-4 text-teal-700" /> Invite a team member
              </span>
            }
            description="They'll get an email to choose a password."
          />
          <CardBody>
            <ActionForm action={inviteMember} resetOnSuccess className="space-y-4">
              <Field id="fullName" label="Full name">
                <Input id="fullName" maxLength={120} required autoComplete="off" />
                <FieldError name="fullName" />
              </Field>
              <Field id="email" label="Email">
                <Input id="email" type="email" maxLength={254} required autoComplete="off" />
                <FieldError name="email" />
              </Field>
              <Field id="jobTitle" label="Job title" optional>
                <Input id="jobTitle" maxLength={80} />
                <FieldError name="jobTitle" />
              </Field>
              <Field id="role" label="Role" hint={admin ? "Client Admins can do everything, including billing." : "You can invite staff."}>
                <Select
                  id="role"
                  defaultValue="client_staff"
                  options={admin ? [{ value: "client_staff", label: "Staff" }, { value: "client_admin", label: "Client Admin" }] : [{ value: "client_staff", label: "Staff" }]}
                />
              </Field>
              <div>
                <p className="mb-2 text-sm font-medium">Staff permissions</p>
                <PermissionPicker idPrefix="invite" selected={DEFAULT_STAFF_PERMISSIONS} grantable={grantable} />
              </div>
              <SubmitButton className="w-full" pendingLabel="Sending invitation…">Send invitation</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
