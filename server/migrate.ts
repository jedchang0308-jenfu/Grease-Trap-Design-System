import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { connectDatabase } from "./db";
import { transaction } from "./auth/session";
import type { PoolClient } from "pg";
import { adoptExistingBaseline } from "./local-adoption";

async function applyFile(client: PoolClient, name: string, filename: string) {
  const sql = await readFile(filename, "utf8");
  const checksum = createHash("sha256")
    .update(sql.replaceAll("\r\n", "\n"))
    .digest("hex");
  const previous = await client.query(
    "SELECT sha256 FROM grease_trap_core.migration_ledger WHERE name=$1",
    [name],
  );
  if (previous.rowCount) {
    if (previous.rows[0].sha256 !== checksum)
      throw new Error("Applied migration changed: " + name);
    return;
  }
  await client.query(sql);
  await client.query(
    "INSERT INTO grease_trap_core.migration_ledger(name,sha256) VALUES ($1,$2)",
    [name, checksum],
  );
}

export async function applyMigrations(
  options: { adoptExisting?: boolean } = {},
) {
  if (options.adoptExisting && process.env.GREASE_TRAP_ENVIRONMENT !== "local")
    throw new Error("Existing-schema adoption is local only.");
  const connection = await connectDatabase("migrator");
  try {
    await transaction(connection.pool, async (client) => {
      await client.query("SET LOCAL ROLE jenfu_grease_trap_migrator");
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended('grease-trap:migrations',0))",
      );
      await client.query(
        "CREATE TABLE IF NOT EXISTS grease_trap_core.migration_ledger (name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())",
      );
      if (options.adoptExisting) await adoptExistingBaseline(client);
      for (const name of [
        "001_cases.sql",
        "002_platform_sessions.sql",
        "003_session_scope_audit.sql",
        "004_local_persistent_sessions.sql",
      ]) {
        await applyFile(client, name, "db/migrations/" + name);
      }
      if (process.env.GREASE_TRAP_ENVIRONMENT === "local") {
        await client.query(await readFile("db/local/standalone.sql", "utf8"));
        await applyFile(
          client,
          "local/002_app_administrator.sql",
          "db/local/002_app_administrator.sql",
        );
        await applyFile(
          client,
          "local/003_legacy_case_number_compatibility.sql",
          "db/local/003_legacy_case_number_compatibility.sql",
        );
      }
    });
  } finally {
    await connection.close();
  }
}
