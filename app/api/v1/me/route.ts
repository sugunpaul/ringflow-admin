import { apiOk, authorizeApi } from "@/lib/api/route-auth";

/** The caller, their open organization, role and effective permissions. */
export async function GET() {
  const auth = await authorizeApi();
  if (!auth.ok) return auth.response;
  const { ws } = auth;
  return apiOk({
    user: { id: ws.user.id, email: ws.user.email, full_name: ws.user.fullName },
    organization: { id: ws.org.id, name: ws.org.name, slug: ws.org.slug, is_sample: ws.org.isSample },
    role: ws.member.role,
    permissions: ws.member.permissions,
    organizations: ws.memberships.map((m) => ({ id: m.organization.id, name: m.organization.name, role: m.role })),
  });
}
