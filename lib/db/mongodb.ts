import "server-only";

import { MongoClient, type Collection, type Db, type Document } from "mongodb";
import { serverEnv } from "@/lib/env.server";
import { ensureSchema, SYSTEM_COLLECTIONS, type AuthTokenDoc, type CounterDoc, type OrganizationDoc, type UserDoc, type WorkspaceSessionDoc } from "@/lib/db/schema";

/**
 * One MongoClient per server process (same pattern as Phase 1). In development
 * the client is kept on globalThis so hot reloads don't open new pools.
 */
const globalForMongo = globalThis as unknown as {
  _ringflowWorkspaceMongo?: { client: MongoClient; ready: Promise<Db> };
};

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("MONGODB_URI is not set");
    this.name = "DatabaseNotConfiguredError";
  }
}

export const isDatabaseConfigured = Boolean(serverEnv.mongodbUri);

/** The connected database, with collections, validators and indexes created on first use. */
export function getDb(): Promise<Db> {
  if (!serverEnv.mongodbUri) return Promise.reject(new DatabaseNotConfiguredError());
  if (!globalForMongo._ringflowWorkspaceMongo) {
    const client = new MongoClient(serverEnv.mongodbUri, { appName: "ringflow-workspace", maxPoolSize: 10, serverSelectionTimeoutMS: 8000 });
    const ready = client
      .connect()
      .then(async (c) => {
        const db = c.db(serverEnv.mongodbDb);
        await ensureSchema(db);
        return db;
      })
      .catch((error: unknown) => {
        globalForMongo._ringflowWorkspaceMongo = undefined;
        void client.close().catch(() => {});
        throw error;
      });
    globalForMongo._ringflowWorkspaceMongo = { client, ready };
  }
  return globalForMongo._ringflowWorkspaceMongo.ready;
}

/** For scripts and tests: closes the shared client so the process can exit. */
export async function closeDb(): Promise<void> {
  const current = globalForMongo._ringflowWorkspaceMongo;
  globalForMongo._ringflowWorkspaceMongo = undefined;
  if (current) await current.client.close();
}

// System collections (identity and sessions). Tenant data goes through lib/db/tenant.ts.
const sys = <T extends Document>(db: Db, name: string) => db.collection<T>(name);
export const usersCol = (db: Db): Collection<UserDoc> => sys<UserDoc>(db, SYSTEM_COLLECTIONS.users);
export const organizationsCol = (db: Db): Collection<OrganizationDoc> => sys<OrganizationDoc>(db, SYSTEM_COLLECTIONS.organizations);
export const sessionsCol = (db: Db): Collection<WorkspaceSessionDoc> => sys<WorkspaceSessionDoc>(db, SYSTEM_COLLECTIONS.sessions);
export const authTokensCol = (db: Db): Collection<AuthTokenDoc> => sys<AuthTokenDoc>(db, SYSTEM_COLLECTIONS.authTokens);
export const countersCol = (db: Db): Collection<CounterDoc> => sys<CounterDoc>(db, SYSTEM_COLLECTIONS.counters);

export async function nextSequence(db: Db, name: string): Promise<number> {
  const r = await countersCol(db).findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
  return r?.seq ?? 1;
}
