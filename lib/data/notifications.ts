import "server-only";

import { tenantDb, type Workspace } from "@/lib/auth/workspace";

export interface NotificationItem {
  id: string;
  category: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
  isSample: boolean;
}

/** The signed-in user's latest notifications in the open organization (own only, enforced by the tenant layer). */
export async function getNotifications(ws: Workspace, limit = 8): Promise<{ items: NotificationItem[]; unread: number }> {
  const t = await tenantDb(ws);
  const [list, unread] = await Promise.all([
    t.find("notifications", {}, { sort: { createdAt: -1 }, limit }),
    t.count("notifications", { readAt: null }),
  ]);
  return {
    unread,
    items: list.map((n) => ({
      id: n._id.toHexString(),
      category: n.category,
      title: n.title,
      body: n.body,
      link: n.link,
      readAt: n.readAt?.toISOString() ?? null,
      createdAt: n.createdAt.toISOString(),
      isSample: n.isSample,
    })),
  };
}
