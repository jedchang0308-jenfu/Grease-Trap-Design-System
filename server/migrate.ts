import { migrationPlan } from "./migration-plan";
import { readFile } from "node:fs/promises";
import { connectDatabase } from "./db";
import { transaction } from "./auth/session";
import { adoptExistingBaseline } from "./local-adoption";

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
      const local = process.env.GREASE_TRAP_ENVIRONMENT === "local";
      const ledger = await client.query<{ name: string; sha256: string }>(
        "SELECT name,sha256 FROM grease_trap_core.migration_ledger ORDER BY applied_at,name",
      );
      const plan = await migrationPlan(ledger.rows, local);
      const apply = async (localOnly: boolean) => {
        for (const item of plan) {
          if (
            item.name.startsWith("local/") !== localOnly ||
            item.disposition !== "PENDING"
          )
            continue;
          await client.query(item.sql);
          await client.query(
            "INSERT INTO grease_trap_core.migration_ledger(name,sha256) VALUES ($1,$2)",
            [item.name, item.expectedSha256],
          );
        }
      };
      await apply(false);
      if (local) {
        await client.query(await readFile("db/local/standalone.sql", "utf8"));
        await apply(true);
      }
    });
  } finally {
    await connection.close();
  }
}
