import { Suspense } from "react";
import { LogoMark } from "@/components/brand/logo";
import { AppShell } from "@/components/shell/app-shell";
import { Spinner } from "@/components/ui/form";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { requireWorkspace } from "@/lib/auth/workspace";
import { getNotifications } from "@/lib/data/notifications";
import { visibleNav } from "@/lib/navigation";

/**
 * Workspace layout. The session is read at request time, so the shell
 * streams in behind a Suspense boundary (Cache Components). Each page checks
 * the session and its own permission again; this layout only draws the frame.
 */
export default function WorkspaceLayout({ children }: LayoutProps<"/app">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: React.ReactNode }) {
  const ws = await requireWorkspace();
  const notifications = await getNotifications(ws).catch(() => ({ items: [], unread: 0 }));
  const membership = ws.memberships.find((m) => m.organization.id === ws.org.id);
  return (
    <AppShell
      nav={visibleNav(ws.member).map(({ key, href, label }) => ({ key, href, label }))}
      org={{ id: ws.org.id, name: ws.org.name, isSample: ws.org.isSample }}
      organizations={ws.memberships.map((m) => ({ id: m.organization.id, name: m.organization.name, roleLabel: ROLE_LABELS[m.role] }))}
      user={{
        fullName: ws.user.fullName,
        email: ws.user.email,
        roleLabel: ROLE_LABELS[ws.member.role],
        jobTitle: membership?.jobTitle ?? null,
      }}
      notifications={notifications}
    >
      {children}
    </AppShell>
  );
}

function ShellFallback() {
  return (
    <div className="flex min-h-dvh">
      <div className="fixed inset-y-0 left-0 hidden w-64 bg-navy lg:block" />
      <div role="status" className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-navy/60 lg:pl-64">
        <LogoMark className="size-10" />
        <span className="flex items-center gap-2">
          <Spinner /> Loading your workspace…
        </span>
      </div>
    </div>
  );
}
