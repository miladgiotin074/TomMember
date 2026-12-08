import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const databaseDir = path.join(root, "data", "pg");
const postgres = new EmbeddedPostgres({
  databaseDir,
  user: "tommember",
  password: "tommember",
  port: 5432,
  persistent: true,
  autoRehydrateSymlinks: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
});

if (!existsSync(path.join(databaseDir, "PG_VERSION"))) {
  await postgres.initialise();
}

await postgres.start();

try {
  await postgres.createDatabase("tommember");
} catch (error) {
  const message = error instanceof Error ? error.message : "create_database_failed";
  if (!message.toLowerCase().includes("already exists")) {
    throw error;
  }
}

console.log("postgres ready at 127.0.0.1:5432 database tommember");
await new Promise(() => undefined);
