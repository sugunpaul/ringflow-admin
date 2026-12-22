import "server-only";

import { io } from "next/cache";
import { cookies } from "next/headers";
import { cache } from "react";
import { ObjectId } from "mongodb";
import { generateToken, hashToken } from "@/lib/auth/crypto";
import { getDb, isDatabaseConfigured, sessionsCol, usersCol } from "@/lib/db/mongodb";
import { serverEnv } from "@/lib/env.server";

/** Separate from Phase 1's `rf_session`: both apps run on the same host in development. */
export const SESSION_COOKIE = "rf_ws_session";
const SESSION_DAYS = 14;

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
}

/** Creates a session and sets the httpOnly cookie. Call from a Server Action or Route Handler. */
export async function createSession(userId: ObjectId): Promise<void> {
  const token = generateToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const db = await getDb();
  await sessionsCol(db).insertOne({ _id: new ObjectId(), tokenHash: hashToken(token), userId, createdAt: now, expiresAt });
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, secure: serverEnv.isProduction, sameSite: "lax", path: "/", expires: expiresAt });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token && isDatabaseConfigured) {
    const db = await getDb();
    await sessionsCol(db).deleteOne({ tokenHash: hashToken(token) });
  }
  store.delete(SESSION_COOKIE);
}

/** Signs the user out everywhere, e.g. after a password change. */
export async function destroyAllSessions(userId: ObjectId): Promise<void> {
  const db = await getDb();
  await sessionsCol(db).deleteMany({ userId });
}

/** The signed-in user, or null. One lookup per request. Reads cookies: render inside <Suspense>. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  if (!isDatabaseConfigured) return null;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  // With partial prefetching, cookies() can resolve during a prefetch render; the
  // session check (current time, database) must only ever run for a real request.
  await io();
  const db = await getDb();
  const session = await sessionsCol(db).findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } });
  if (!session) return null;
  const user = await usersCol(db).findOne({ _id: session.userId }, { projection: { email: 1, fullName: 1 } });
  if (!user) return null;
  return { id: user._id.toHexString(), email: user.email, fullName: user.fullName };
});
