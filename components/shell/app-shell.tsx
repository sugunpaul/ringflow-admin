"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BarChart3,
  Bell,
  Building2,
  ChevronDown,
  CreditCard,
  FileText,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  MessageCircle,
  MessagesSquare,
  Mic,
  Phone,
  Plug,
  Settings,
  Users,
  Workflow,
  X,
  type LucideIcon,
} from "lucide-react";
import { logout, switchOrganization } from "@/app/actions/auth";
import { markAllNotificationsRead } from "@/app/actions/notifications";
import { Logo } from "@/components/brand/logo";
import { SampleBadge } from "@/components/ui/badge";
import { formatRelative } from "@/lib/dates";
import type { NotificationItem } from "@/lib/data/notifications";
import { cn, initials } from "@/lib/utils";

const NAV_ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  calls: Phone,
  enquiries: FileText,
  whatsapp: MessageCircle,
  "call-automation": Workflow,
  "greeting-settings": Mic,
  "whatsapp-templates": MessagesSquare,
  integrations: Plug,
  team: Users,
  reports: BarChart3,
  billing: CreditCard,
  support: LifeBuoy,
  "business-settings": Settings,
};

export interface ShellProps {
  nav: { key: string; href: string; label: string }[];
  org: { id: string; name: string; isSample: boolean };
  organizations: { id: string; name: string; roleLabel: string }[];
  user: { fullName: string; email: string; roleLabel: string; jobTitle: string | null };
  notifications: { items: NotificationItem[]; unread: number };
  children: ReactNode;
}

export function AppShell({ nav, org, organizations, user, notifications, children }: ShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    // Close the mobile drawer after navigating.
    setLastPath(pathname);
    setMobileOpen(false);
  }

  const sidebar = (
    <nav aria-label="Workspace" className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5">
        <Logo tone="light" />
      </div>
      <ul className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
        {nav.map((item) => {
          const Icon = NAV_ICONS[item.key] ?? LayoutDashboard;
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  active ? "bg-white/12 text-white" : "text-white/65 hover:bg-white/6 hover:text-white",
                )}
              >
                <Icon aria-hidden className={cn("size-4.5 shrink-0", active ? "text-teal-100" : "text-white/50")} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="m-3 rounded-lg bg-white/6 p-3 text-xs text-white/60">
        <p className="font-semibold text-white/85">{org.name}</p>
        <p className="mt-0.5">Signed in as {user.roleLabel}</p>
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>

      <aside className="fixed inset-y-0 left-0 hidden w-64 bg-navy lg:block">{sidebar}</aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button type="button" aria-label="Close navigation" className="absolute inset-0 bg-navy-950/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative h-full w-72 bg-navy animate-fade-in">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-3 rounded-lg p-1.5 text-white/70 hover:bg-white/10"
              aria-label="Close navigation"
            >
              <X aria-hidden className="size-5" />
            </button>
            {sidebar}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-white/95 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            className="rounded-lg p-2 text-navy hover:bg-navy-50 lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu aria-hidden className="size-5" />
          </button>

          <div className="flex min-w-0 items-center gap-2">
            <Building2 aria-hidden className="hidden size-4 shrink-0 text-navy/45 sm:block" />
            {organizations.length > 1 ? (
              <OrganizationSwitcher current={org} organizations={organizations} />
            ) : (
              <span className="truncate font-display font-semibold">{org.name}</span>
            )}
            {org.isSample ? <SampleBadge className="hidden sm:inline-flex" /> : null}
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            <NotificationsMenu {...notifications} />
            <UserMenu user={user} />
          </div>
        </header>

        <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}

/** A button-triggered panel that closes on outside click and Escape. */
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return { open, setOpen, ref };
}

function OrganizationSwitcher({
  current,
  organizations,
}: {
  current: { id: string; name: string };
  organizations: { id: string; name: string; roleLabel: string }[];
}) {
  const { open, setOpen, ref } = usePopover();
  return (
    <div ref={ref} className="relative min-w-0">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen(!open)}
        className="flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 font-display font-semibold hover:bg-navy-50"
      >
        <span className="truncate">{current.name}</span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-navy/50" />
      </button>
      {open ? (
        <div className="absolute left-0 mt-2 w-72 rounded-xl border border-line bg-white p-1.5 shadow-lg animate-fade-in">
          <p className="px-2.5 py-1.5 text-xs font-semibold text-navy/50 uppercase">Your organizations</p>
          {organizations.map((o) => (
            <form key={o.id} action={switchOrganization}>
              <input type="hidden" name="organizationId" value={o.id} />
              <button
                type="submit"
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-navy-50",
                  o.id === current.id && "bg-teal-50",
                )}
              >
                <span className="truncate font-medium">{o.name}</span>
                <span className="shrink-0 text-xs text-navy/55">{o.roleLabel}</span>
              </button>
            </form>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function NotificationsMenu({ items, unread }: { items: NotificationItem[]; unread: number }) {
  const { open, setOpen, ref } = usePopover();
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        onClick={() => setOpen(!open)}
        className="relative rounded-lg p-2 text-navy hover:bg-navy-50"
      >
        <Bell aria-hidden className="size-5" />
        {unread ? (
          <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-status-critical px-1 text-[10px] leading-4 font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="absolute right-0 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-white shadow-lg animate-fade-in">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="font-semibold">Notifications</p>
            {unread ? (
              <form action={markAllNotificationsRead}>
                <button type="submit" className="text-xs font-semibold text-teal-700 hover:underline">
                  Mark all as read
                </button>
              </form>
            ) : null}
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-navy/60">You&apos;re all caught up.</p>
          ) : (
            <ul className="max-h-96 divide-y divide-line overflow-y-auto">
              {items.map((n) => (
                <li key={n.id}>
                  <Link
                    href={n.link ?? "/app/dashboard"}
                    onClick={() => setOpen(false)}
                    className={cn("block px-4 py-3 hover:bg-navy-50", !n.readAt && "bg-teal-50/50")}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold">
                        {!n.readAt ? <span className="mr-1.5 inline-block size-2 rounded-full bg-teal" aria-label="Unread" /> : null}
                        {n.title}
                      </p>
                      <span className="shrink-0 text-xs text-navy/50">{formatRelative(n.createdAt)}</span>
                    </div>
                    {n.body ? <p className="mt-0.5 text-xs text-navy/60">{n.body}</p> : null}
                    {n.isSample ? <SampleBadge className="mt-1.5" /> : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

function UserMenu({ user }: { user: ShellProps["user"] }) {
  const { open, setOpen, ref } = usePopover();
  const name = user.fullName || user.email;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label="Account menu"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 rounded-lg p-1 pr-2 hover:bg-navy-50"
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-navy text-xs font-bold text-white">{initials(name)}</span>
        <span className="hidden text-left leading-tight md:block">
          <span className="block max-w-40 truncate text-sm font-semibold">{name}</span>
          <span className="block text-xs text-navy/55">{user.roleLabel}</span>
        </span>
        <ChevronDown aria-hidden className="hidden size-4 text-navy/50 md:block" />
      </button>
      {open ? (
        <div className="absolute right-0 mt-2 w-64 rounded-xl border border-line bg-white p-1.5 shadow-lg animate-fade-in">
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-semibold">{name}</p>
            <p className="truncate text-xs text-navy/60">{user.email}</p>
            <p className="mt-1 text-xs text-navy/60">
              {user.roleLabel}
              {user.jobTitle ? ` · ${user.jobTitle}` : ""}
            </p>
          </div>
          <div className="my-1 border-t border-line" />
          <form action={logout}>
            <button type="submit" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-navy hover:bg-navy-50">
              <LogOut aria-hidden className="size-4" /> Log out
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
