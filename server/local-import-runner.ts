import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { localDatabaseUrl, connectDatabase } from "./db";
import { acquire } from "./local-host";
import {
  prepareLegacyJsonImport,
  applyLegacyJsonImport,
} from "./legacy-json-import";
export async function runLegacyJsonImport(options: {
  source: string;
  expectedSourceSha256?: string;
  apply: boolean;
}) {
  if (
    process.env.K_SERVICE ||
    process.env.CLOUD_RUN_JOB ||
    (process.env.GREASE_TRAP_ENVIRONMENT &&
      process.env.GREASE_TRAP_ENVIRONMENT !== "local")
  )
    throw Error("Legacy JSON import is local only.");
  process.env.GREASE_TRAP_ENVIRONMENT = "local";
  const url = localDatabaseUrl();
  const bytes = await readFile(options.source);
  const expected =
    options.expectedSourceSha256 ??
    createHash("sha256").update(bytes).digest("hex");
  if (options.apply && !options.expectedSourceSha256)
    throw Error("Apply requires the reviewed source SHA256.");
  const plan = prepareLegacyJsonImport(bytes, expected);
  const release = await acquire("legacy-import", url);
  try {
    const db = await connectDatabase("migrator");
    try {
      const client = await db.pool.connect();
      try {
        await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
        const target = (
          await client.query(
            "SELECT current_database() db,host(inet_server_addr()) host,inet_server_port() port",
          )
        ).rows[0];
        if (
          target.db !== url.pathname.slice(1) ||
          target.host !== "127.0.0.1" ||
          target.port !== Number(url.port || 5432)
        )
          throw Error(
            "Legacy import target differs from the qualified local binding.",
          );
        const result = await applyLegacyJsonImport(client, plan, {
          expectedSourceSha256: expected,
          apply: options.apply,
        });
        await client.query(options.apply ? "COMMIT" : "ROLLBACK");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    } finally {
      await db.close();
    }
  } finally {
    await release();
  }
}
