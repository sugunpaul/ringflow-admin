/**
 * Creates the two demo organizations (Sunrise Hotel, Green Valley Resorts)
 * with their admin and staff logins and SAMPLE DATA.
 *
 *   npm run seed:demo             # create if missing
 *   npm run seed:demo -- --reset  # delete and recreate the demo organizations
 *
 * Reads MONGODB_URI / MONGODB_DB from .env.local. Demo logins use
 * DEMO_USER_PASSWORD; on a local database (localhost) a default demo password
 * is used when it isn't set. Refuses to run in production.
 */
import { config } from "dotenv";
import type { ObjectId } from "mongodb";
import { DEMO_ORGANIZATIONS } from "./demo/organizations";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

/** Only ever used against a database on this machine. */
export const LOCAL_DEMO_PASSWORD = "RingflowDemo2026!";

function fail(message: string): never {
  console.error(`seed:demo: ${message}`);
  process.exit(1);
}

const uri = process.env.MONGODB_URI;
const reset = process.argv.includes("--reset");
if (!uri) fail("set MONGODB_URI in .env.local (run `npm run db:local` for a local database)");
if (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production") fail("refusing to seed demo data in production");

const isLocal = /^mongodb:\/\/(?:[^@/]*@)?(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:[/?]|$)/.test(uri);
const password = process.env.DEMO_USER_PASSWORD || (isLocal ? LOCAL_DEMO_PASSWORD : undefined);
if (!password) fail("set DEMO_USER_PASSWORD (12+ characters) for the demo logins; a default is only used for a local database");
if (password.length < 12 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) fail("DEMO_USER_PASSWORD needs 12+ characters with a letter and a number");

async function main() {
  // Imported after dotenv so the server env module sees MONGODB_URI.
  const { getDb, closeDb, usersCol } = await import("@/lib/db/mongodb");
  const { hashPassword } = await import("@/lib/auth/crypto");
  const { createSampleOrganization, deleteSampleOrganization } = await import("@/lib/db/sample-data");
  const db = await getDb();
  const passwordHash = await hashPassword(password!);

  async function ensureUser(email: string, fullName: string, businessName: string): Promise<ObjectId> {
    const now = new Date();
    const r = await usersCol(db).findOneAndUpdate(
      { email },
      {
        $set: { passwordHash, fullName, updatedAt: now },
        $setOnInsert: { email, businessName, createdAt: now },
        $max: { emailVerifiedAt: now },
      },
      { upsert: true, returnDocument: "after" },
    );
    if (!r) fail(`could not create ${email}`);
    return r._id;
  }

  try {
    for (const org of DEMO_ORGANIZATIONS) {
      const exists = await db.collection("organizations").findOne({ slug: org.slug });
      if (exists && !reset) {
        console.log(`- ${org.name}: already exists (use --reset to recreate)`);
        for (const user of org.users) await ensureUser(user.email, user.fullName, org.name);
        continue;
      }
      if (exists) await deleteSampleOrganization(db, org.slug);

      const members = [];
      for (const user of org.users) {
        members.push({ userId: await ensureUser(user.email, user.fullName, org.name), fullName: user.fullName, jobTitle: user.jobTitle, role: user.role, permissions: user.permissions });
      }
      const orgId = await createSampleOrganization(db, { ...org, members });
      console.log(`+ ${org.name} (${orgId.toHexString()})`);
      for (const user of org.users) console.log(`    ${user.role === "client_admin" ? "Client Admin" : "Staff       "}  ${user.email}`);
    }
    console.log(
      process.env.DEMO_USER_PASSWORD
        ? "\nDemo logins use the password in DEMO_USER_PASSWORD."
        : `\nDemo logins use the local demo password: ${LOCAL_DEMO_PASSWORD}`,
    );
    console.log("Everything created is labelled SAMPLE DATA.");
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => fail(error instanceof Error ? error.message : String(error)));
