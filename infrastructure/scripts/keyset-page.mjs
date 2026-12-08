const enabled = process.env.RUN_KEYSET_BENCH === "1";

if (!enabled) {
  console.log("Keyset bench is idle. Set RUN_KEYSET_BENCH=1 and DATABASE_URL when you want to time pages of 50.");
  process.exit(0);
}

if (process.env.DATABASE_URL === undefined || process.env.DATABASE_URL.length === 0) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const { createRequire } = await import("node:module");
const require = createRequire(new URL("../../packages/database/package.json", import.meta.url));
const { Client } = require("pg");
const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const started = Date.now();
let cursor = null;
let pages = 0;
do {
  const result =
    cursor === null
      ? await client.query(
          `SELECT id, created_at
           FROM telegram_sessions
           WHERE deleted_at IS NULL
           ORDER BY created_at DESC, id DESC
           LIMIT 50`,
        )
      : await client.query(
          `SELECT id, created_at
           FROM telegram_sessions
           WHERE deleted_at IS NULL
             AND (created_at < $1 OR (created_at = $1 AND id < $2))
           ORDER BY created_at DESC, id DESC
           LIMIT 50`,
          [cursor.createdAt, cursor.id],
        );
  pages += 1;
  const last = result.rows[result.rows.length - 1];
  cursor = result.rows.length === 50 && last !== undefined ? { createdAt: last.created_at, id: last.id } : null;
} while (cursor !== null && pages < 1000);
console.log(`pages=${pages} elapsedMs=${Date.now() - started}`);
await client.end();
