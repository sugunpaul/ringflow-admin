/**
 * A local MongoDB for development, with no install needed:
 *
 *   npm run db:local
 *
 * Runs mongod (downloaded once by mongodb-memory-server) on 127.0.0.1:27017
 * and keeps the data in .data/mongodb between runs. Leave it running in its
 * own terminal and set MONGODB_URI=mongodb://127.0.0.1:27017 in .env.local.
 */
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server";

const port = Number(process.env.MONGO_LOCAL_PORT ?? 27017);
const dbPath = resolve(".data/mongodb");

async function main() {
  mkdirSync(dbPath, { recursive: true });
  const server = await MongoMemoryServer.create({
    instance: { port, ip: "127.0.0.1", dbPath, storageEngine: "wiredTiger" },
  });
  console.log(`MongoDB is running at mongodb://127.0.0.1:${port} (data in ${dbPath})`);
  console.log("Press Ctrl+C to stop.");

  const stop = async () => {
    await server.stop({ doCleanup: false });
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((error: unknown) => {
  console.error("db:local:", error instanceof Error ? error.message : error);
  process.exit(1);
});
