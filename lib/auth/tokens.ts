import "server-only";

import { io } from "next/cache";
import { ObjectId } from "mongodb";
import { generateToken, hashToken } from "@/lib/auth/crypto";
import { authTokensCol, getDb, isDatabaseConfigured } from "@/lib/db/mongodb";
import type { AuthTokenPurpose } from "@/lib/db/schema";

const LIFETIME_MINUTES: Record<AuthTokenPurpose, number> = {
  verify_email: 24 * 60,
  reset_password: 60,
  invite: 7 * 24 * 60,
};

/** Creates a single-use email token. Earlier unused tokens for the same purpose stop working. */
export async function issueToken(userId: ObjectId, purpose: AuthTokenPurpose): Promise<string> {
  const db = await getDb();
  const now = new Date();
  await authTokensCol(db).updateMany({ userId, purpose, usedAt: null }, { $set: { usedAt: now } });
  const token = generateToken();
  await authTokensCol(db).insertOne({
    _id: new ObjectId(),
    tokenHash: hashToken(token),
    userId,
    purpose,
    createdAt: now,
    expiresAt: new Date(now.getTime() + LIFETIME_MINUTES[purpose] * 60_000),
    usedAt: null,
  });
  return token;
}

/** The user a token belongs to, if it is unused and unexpired. Doesn't consume it. */
export async function peekToken(token: string | undefined | null, purposes: AuthTokenPurpose[]) {
  if (!token || token.length > 200 || !isDatabaseConfigured) return null;
  // Request-time only: keeps the expiry check (current time) out of prerenders and prefetches.
  await io();
  const db = await getDb();
  return authTokensCol(db).findOne({ tokenHash: hashToken(token), purpose: { $in: purposes }, usedAt: null, expiresAt: { $gt: new Date() } });
}

/** Marks a token used, atomically: the same link can't be used twice. */
export async function consumeToken(token: string, purposes: AuthTokenPurpose[]) {
  if (!token || token.length > 200) return null;
  const db = await getDb();
  return authTokensCol(db).findOneAndUpdate(
    { tokenHash: hashToken(token), purpose: { $in: purposes }, usedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
    { returnDocument: "after" },
  );
}
