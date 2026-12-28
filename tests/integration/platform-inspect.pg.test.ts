import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { expect, it } from "vitest";
import { inspectReleaseDatabase } from "../../server/inspect";

const url = process.env.INSPECT_TEST_DATABASE_URL;
it.skipIf(!url)(
  "enforces the real read-only metadata transaction on dedicated CI PostgreSQL17",
  async () => {
    const target = new URL(url!);
    if (
      process.env.CI !== "true" ||
      process.env.GITHUB_ACTIONS !== "true" ||
      target.hostname !== "127.0.0.1" ||
      target.port !== "5432" ||
      target.pathname !== "/jenfu_prod" ||
      target.username !== "postgres"
    )
      throw new Error(
        "Inspect fixture requires the disposable GitHub CI database",
      );
    const admin = new Pool({ connectionString: url, max: 1 });
    const login = "grease-trap-prod-migrator@jenfu-platform-prod.iam";
    const role = "jenfu_grease_trap_migrator";
    let reader: Pool | undefined;
    try {
      const existing = await admin.query(
        "SELECT to_regnamespace('grease_trap_core') AS schema",
      );
      if (existing.rows[0].schema)
        throw new Error(
          "Inspect fixture database must be empty; never reset it",
        );
      await admin.query(`CREATE ROLE ${role} NOLOGIN;
        CREATE ROLE "${login}" LOGIN NOINHERIT;
        GRANT ${role} TO "${login}";
        CREATE SCHEMA grease_trap_core AUTHORIZATION ${role};
        CREATE SCHEMA grease_trap_contract AUTHORIZATION ${role};
        CREATE SCHEMA orgmaster_contract;
        CREATE SCHEMA platform_contract;
        GRANT USAGE ON SCHEMA orgmaster_contract,platform_contract,grease_trap_core TO jenfu_grease_trap_runtime;
        GRANT USAGE ON SCHEMA grease_trap_contract TO jenfu_platform_migrator,jenfu_orgmaster_migrator;
        CREATE FUNCTION orgmaster_contract.read_grease_trap_grant_v1(text,text) RETURNS integer LANGUAGE SQL AS 'SELECT 1';
        CREATE FUNCTION platform_contract.read_grease_trap_principal_auth_state_v1(text) RETURNS integer LANGUAGE SQL AS 'SELECT 1';
        REVOKE ALL ON FUNCTION orgmaster_contract.read_grease_trap_grant_v1(text,text) FROM PUBLIC;
        REVOKE ALL ON FUNCTION platform_contract.read_grease_trap_principal_auth_state_v1(text) FROM PUBLIC;
        GRANT EXECUTE ON FUNCTION orgmaster_contract.read_grease_trap_grant_v1(text,text),platform_contract.read_grease_trap_principal_auth_state_v1(text) TO jenfu_grease_trap_runtime;
        CREATE FUNCTION platform_contract.login_active_v1(text,bigint,text) RETURNS boolean LANGUAGE SQL AS 'SELECT true';
        REVOKE ALL ON FUNCTION platform_contract.login_active_v1(text,bigint,text) FROM PUBLIC;
        GRANT EXECUTE ON FUNCTION platform_contract.login_active_v1(text,bigint,text) TO jenfu_grease_trap_runtime;
        SET ROLE ${role};
        CREATE TABLE grease_trap_core.migration_ledger(name text PRIMARY KEY,sha256 text NOT NULL)`);
      async function apply(name: string) {
        const source = await readFile("db/migrations/" + name, "utf8");
        await admin.query(source);
        await admin.query(
          "INSERT INTO grease_trap_core.migration_ledger VALUES ($1,$2)",
          [
            name,
            createHash("sha256")
              .update(source.replaceAll("\r\n", "\n"))
              .digest("hex"),
          ],
        );
      }
      await apply("001_cases.sql");
      await apply("002_platform_sessions.sql");
      reader = new Pool({
        host: "127.0.0.1",
        port: 5432,
        database: "jenfu_prod",
        user: login,
        options: "-c role=" + role,
        max: 1,
      });
      const client = await reader.connect();
      try {
        const before = await inspectReleaseDatabase(client);
        expect(before.readOnly).toBe(true);
        expect(before.target.read_only).toBe("on");
        expect(before.pendingMigrations).toEqual([
          "003_session_scope_audit.sql",
          "004_local_persistent_sessions.sql",
          "005_case_operations.sql",
          "006_release_notice.sql",
          "007_case_operation_binding.sql",
          "008_platform_login_generation.sql",
        ]);
        expect(
          (
            await admin.query(
              "SELECT count(*)::int n FROM grease_trap_core.migration_ledger",
            )
          ).rows[0].n,
        ).toBe(2);
        await client.query("BEGIN READ ONLY");
        await expect(
          client.query("DELETE FROM grease_trap_core.migration_ledger"),
        ).rejects.toMatchObject({ code: "25006" });
        await client.query("ROLLBACK");
        await apply("003_session_scope_audit.sql");
        expect(
          (await inspectReleaseDatabase(client)).pendingMigrations,
        ).toEqual([
          "004_local_persistent_sessions.sql",
          "005_case_operations.sql",
          "006_release_notice.sql",
          "007_case_operation_binding.sql",
          "008_platform_login_generation.sql",
        ]);
        await apply("004_local_persistent_sessions.sql");
        expect(
          (await inspectReleaseDatabase(client)).pendingMigrations,
        ).toEqual([
          "005_case_operations.sql",
          "006_release_notice.sql",
          "007_case_operation_binding.sql",
          "008_platform_login_generation.sql",
        ]);
        await apply("005_case_operations.sql");
        expect(
          (await inspectReleaseDatabase(client)).pendingMigrations,
        ).toEqual([
          "006_release_notice.sql",
          "007_case_operation_binding.sql",
          "008_platform_login_generation.sql",
        ]);
        await apply("006_release_notice.sql");
        expect(
          (await inspectReleaseDatabase(client)).pendingMigrations,
        ).toEqual([
          "007_case_operation_binding.sql",
          "008_platform_login_generation.sql",
        ]);
        await apply("007_case_operation_binding.sql");
        expect(
          (await inspectReleaseDatabase(client)).pendingMigrations,
        ).toEqual(["008_platform_login_generation.sql"]);
        await apply("008_platform_login_generation.sql");
        expect(
          (await inspectReleaseDatabase(client)).pendingMigrations,
        ).toEqual([]);
        await admin.query(
          "UPDATE grease_trap_core.migration_ledger SET sha256=$1 WHERE name='003_session_scope_audit.sql'",
          ["0".repeat(64)],
        );
        await expect(inspectReleaseDatabase(client)).rejects.toThrow(
          "GREASE_INSPECT_MIGRATION_CHECKSUM_DRIFT",
        );
      } finally {
        client.release();
      }
    } finally {
      await reader?.end();
      await admin.end();
    }
  },
  30000,
);
