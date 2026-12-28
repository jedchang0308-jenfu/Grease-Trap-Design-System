import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import {
  adoptExistingBaseline,
  schemaSnapshot,
  snapshotDifferences,
} from "../../server/local-adoption";
import { applyMigrations } from "../../server/migrate";
const url = process.env.ADOPTION_TEST_DATABASE_URL;
describe.skipIf(!url)(
  "source-bound adoption on native disposable PostgreSQL",
  () => {
    const pool = new Pool({ connectionString: url, max: 2 });
    beforeAll(async () => {
      const target = new URL(url!);
      if (
        !["localhost", "127.0.0.1"].includes(target.hostname) ||
        !/^\/grease_adoption_[a-z0-9_]+$/.test(target.pathname)
      )
        throw Error("Use a dedicated disposable adoption database");
      if (
        (await pool.query("SELECT to_regnamespace('grease_trap_core') present"))
          .rows[0].present
      )
        throw Error("Never reset an existing adoption fixture");
      vi.stubEnv("GREASE_TRAP_ENVIRONMENT", "local");
      vi.stubEnv("DATABASE_URL", url!);
      await pool.query(await readFile("db/local/foundation.sql", "utf8"));
      await pool.query("SET ROLE jenfu_grease_trap_migrator");
      for (const file of ["001_cases.sql", "002_platform_sessions.sql"])
        await pool.query(
          (await readFile("db/migrations/" + file, "utf8")).replaceAll(
            "\r\n",
            "\n",
          ),
        );
    });
    afterAll(async () => {
      vi.unstubAllEnvs();
      await pool.end();
    });
    it("reconstructs the sealed baseline using original 001/002 SQL", async () => {
      const manifest = JSON.parse(
        await readFile("db/local/adoption-001-002.json", "utf8"),
      );
      expect(
        snapshotDifferences(manifest.schema, await schemaSnapshot(pool)),
      ).toEqual([]);
    });
    it("rejects a real schema drift and writes no adoption receipt", async () => {
      const client = await pool.connect();
      await client.query("BEGIN");
      try {
        await client.query("SET LOCAL ROLE jenfu_grease_trap_migrator");
        await client.query(
          "CREATE TABLE grease_trap_core.migration_ledger(name text PRIMARY KEY,sha256 text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())",
        );
        await client.query(
          "ALTER TABLE grease_trap_core.case_number_counters ALTER COLUMN last_number TYPE bigint",
        );
        await expect(adoptExistingBaseline(client)).rejects.toThrow(
          "Existing schema differs",
        );
        expect(
          (
            await client.query(
              "SELECT count(*)::int n FROM grease_trap_core.migration_ledger",
            )
          ).rows[0].n,
        ).toBe(0);
        expect(
          (
            await client.query(
              "SELECT to_regclass('grease_trap_core.local_schema_adoptions') receipt",
            )
          ).rows[0].receipt,
        ).toBeNull();
      } finally {
        await client.query("ROLLBACK");
        client.release();
      }
    });
    it("adopts exact existing rows truthfully then applies only forward/local migrations", async () => {
      await pool.query(
        "INSERT INTO grease_trap_core.case_number_counters VALUES('991231',7)",
      );
      await pool.query(
        "INSERT INTO grease_trap_core.sessions VALUES('synthetic-retained-token-hash','retained-principal','retained-employee',1,'2099-01-01T00:00:00Z')",
      );
      const client = await pool.connect();
      await client.query("BEGIN");
      try {
        await client.query("SET LOCAL ROLE jenfu_grease_trap_migrator");
        await client.query(
          "CREATE TABLE grease_trap_core.migration_ledger(name text PRIMARY KEY,sha256 text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())",
        );
        await adoptExistingBaseline(client);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
      expect(
        (
          await pool.query(
            "SELECT origin FROM grease_trap_core.migration_ledger ORDER BY name",
          )
        ).rows.map((row) => row.origin),
      ).toEqual(["adopted-existing", "adopted-existing"]);
      const adopted = (
        await pool.query(
          "SELECT receipt FROM grease_trap_core.local_schema_adoptions",
        )
      ).rows[0].receipt;
      expect(adopted.operation).toBe("ADOPT_EXISTING");
      expect(adopted.oldSqlExecuted).toBe(false);
      expect(adopted.retainedRows.sessions).toBe("1");
      await applyMigrations({ adoptExisting: true });
      expect(
        (
          await pool.query(
            "SELECT name,origin FROM grease_trap_core.migration_ledger ORDER BY name",
          )
        ).rows,
      ).toEqual([
        { name: "001_cases.sql", origin: "adopted-existing" },
        { name: "002_platform_sessions.sql", origin: "adopted-existing" },
        { name: "003_session_scope_audit.sql", origin: "executed" },
        { name: "004_local_persistent_sessions.sql", origin: "executed" },
        { name: "005_case_operations.sql", origin: "executed" },
        { name: "006_release_notice.sql", origin: "executed" },
        { name: "007_case_operation_binding.sql", origin: "executed" },
        { name: "008_platform_login_generation.sql", origin: "executed" },
        { name: "local/002_app_administrator.sql", origin: "executed" },
        {
          name: "local/003_legacy_case_number_compatibility.sql",
          origin: "executed",
        },
      ]);
      expect(
        (
          await pool.query(
            "SELECT last_number FROM grease_trap_core.case_number_counters WHERE number_date='991231'",
          )
        ).rows[0].last_number,
      ).toBe(7);
      expect(
        (
          await pool.query(
            "SELECT principal_id,session_mode FROM grease_trap_core.sessions WHERE token_hash='synthetic-retained-token-hash'",
          )
        ).rows,
      ).toEqual([
        { principal_id: "retained-principal", session_mode: "integrated" },
      ]);
      await applyMigrations({ adoptExisting: true });
      expect(
        (
          await pool.query(
            "SELECT count(*)::int n FROM grease_trap_core.local_schema_adoptions",
          )
        ).rows[0].n,
      ).toBe(1);
    });
  },
);
