import "server-only";

import { ObjectId } from "mongodb";
import { unusablePasswordHash } from "@/lib/auth/crypto";
import { getDb, usersCol } from "@/lib/db/mongodb";

export async function findUserByEmail(email: string) {
  const db = await getDb();
  return usersCol(db).findOne({ email: email.trim().toLowerCase() });
}

/**
 * Creates the account for an invited person. It has no usable password until
 * they open the invitation link and choose one, which also verifies the email.
 * Shape is compatible with Phase 1's `users` validator.
 */
export async function createInvitedUser(email: string, fullName: string, businessName: string): Promise<ObjectId> {
  const db = await getDb();
  const now = new Date();
  const _id = new ObjectId();
  await usersCol(db).insertOne({
    _id,
    email: email.trim().toLowerCase(),
    passwordHash: unusablePasswordHash(),
    fullName,
    businessName,
    emailVerifiedAt: null,
    createdAt: now,
    updatedAt: now,
  });
  return _id;
}

/** Sets a new password (from a consumed reset/invite token); the link also proves the email. */
export async function setPasswordAndVerify(userId: ObjectId, passwordHash: string): Promise<void> {
  const db = await getDb();
  const now = new Date();
  // $max keeps an earlier verification date and sets one when it is missing or null.
  await usersCol(db).updateOne({ _id: userId }, { $set: { passwordHash, updatedAt: now }, $max: { emailVerifiedAt: now } });
}

export async function markEmailVerified(userId: ObjectId): Promise<void> {
  const db = await getDb();
  const now = new Date();
  await usersCol(db).updateOne({ _id: userId }, { $max: { emailVerifiedAt: now }, $set: { updatedAt: now } });
}

/**
 * Names and emails for user ids the caller already obtained from its own
 * organization's documents (members, assignees, authors). Never pass ids from a request.
 */
export async function userProfiles(ids: ObjectId[]): Promise<Map<string, { fullName: string; email: string }>> {
  if (!ids.length) return new Map();
  const db = await getDb();
  const users = await usersCol(db)
    .find({ _id: { $in: ids } }, { projection: { fullName: 1, email: 1 } })
    .toArray();
  return new Map(users.map((u) => [u._id.toHexString(), { fullName: u.fullName, email: u.email }]));
}

/** Removes an invited account that never got a membership (invitation failed half-way). */
export async function deleteUnusedInvitedUser(userId: ObjectId): Promise<void> {
  const db = await getDb();
  await usersCol(db).deleteOne({ _id: userId, passwordHash: { $regex: "^!unset\\$" } });
}
