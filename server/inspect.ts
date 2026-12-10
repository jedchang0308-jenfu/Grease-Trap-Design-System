import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { PoolClient } from "pg";
import { connectDatabase } from "./db";

const migrations = [
  "001_cases.sql",
  "002_platform_sessions.sql",
  "003_session_scope_audit.sql",
  "004_local_persistent_sessions.sql",
] as const;
const login = "grease-trap-prod-migrator@jenfu-platform-prod.iam";
const role = "jenfu_grease_trap_migrator";

export function assertInspectEnvironment(env: NodeJS.ProcessEnv) {
  if (
    env.GREASE_TRAP_ENVIRONMENT !== "prod" ||
    env.CLOUD_RUN_JOB !== "grease-trap-prod-migrate" ||
    env.K_SERVICE ||
    env.DATABASE_URL ||
    (env.GOOGLE_CLOUD_PROJECT &&
      env.GOOGLE_CLOUD_PROJECT !== "jenfu-platform-prod")
  )
    throw new Error("GREASE_INSPECT_ENVIRONMENT_INVALID");
}

/** Metadata only: no person, session token, case, or upstream authorization query. */
export async function inspectReleaseDatabase(client: PoolClient) {
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    await client.query("SET LOCAL statement_timeout = '10s'");
    await client.query("SET LOCAL lock_timeout = '3s'");
    const target = (
      await client.query<{
        database: string;
        login: string;
        role: string;
        read_only: string;
        server_version: string;
      }>(`SELECT current_database() AS database, session_user AS login,
        current_user AS role, current_setting('transaction_read_only') AS read_only,
        current_setting('server_version_num') AS server_version`)
    ).rows[0];
    if (
      target?.database !== "jenfu_prod" ||
      target.login !== login ||
      target.role !== role ||
      target.read_only !== "on" ||
      Math.floor(Number(target.server_version) / 10000) !== 17
    )
      throw new Error("GREASE_INSPECT_DATABASE_TARGET_INVALID");
    const ledger = (
      await client.query<{ name: string; sha256: string }>(
        "SELECT name,sha256 FROM grease_trap_core.migration_ledger ORDER BY name",
      )
    ).rows;
    if (
      ledger.length < 2 ||
      ledger.length > migrations.length ||
      ledger.some((row, index) => row.name !== migrations[index])
    )
      throw new Error("GREASE_INSPECT_LEDGER_PREFIX_INVALID");
    const checks = await Promise.all(
      migrations.map(async (name) => {
        const source = await readFile("db/migrations/" + name, "utf8");
        const expectedSha256 = createHash("sha256")
          .update(source.replaceAll("\r\n", "\n"))
          .digest("hex");
        const applied = ledger.find((row) => row.name === name);
        if (applied && applied.sha256 !== expectedSha256)
          throw new Error("GREASE_INSPECT_MIGRATION_CHECKSUM_DRIFT");
        return {
          name,
          expectedSha256,
          disposition: applied ? "APPLIED_MATCH" : "PENDING",
        };
      }),
    );
    const contracts = (
      await client.query<{
        schema: string;
        name: string;
        arguments: string;
        runtime_execute: boolean;
        runtime_usage: boolean;
        platform_execute: boolean;
        platform_usage: boolean;
        orgmaster_execute: boolean;
        orgmaster_usage: boolean;
        public_execute: boolean;
      }>(`SELECT n.nspname AS schema,p.proname AS name,
        pg_catalog.oidvectortypes(p.proargtypes) AS arguments,
        has_function_privilege('jenfu_grease_trap_runtime',p.oid,'EXECUTE') AS runtime_execute,
        has_schema_privilege('jenfu_grease_trap_runtime',n.oid,'USAGE') AS runtime_usage,
        has_function_privilege('jenfu_platform_migrator',p.oid,'EXECUTE') AS platform_execute,
        has_schema_privilege('jenfu_platform_migrator',n.oid,'USAGE') AS platform_usage,
        has_function_privilege('jenfu_orgmaster_migrator',p.oid,'EXECUTE') AS orgmaster_execute,
        has_schema_privilege('jenfu_orgmaster_migrator',n.oid,'USAGE') AS orgmaster_usage,
        EXISTS(SELECT 1 FROM pg_catalog.aclexplode(coalesce(p.proacl,
          pg_catalog.acldefault('f',p.proowner))) a
          WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS public_execute
        FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
        WHERE (n.nspname,p.proname) IN (
          ('orgmaster_contract','read_grease_trap_grant_v1'),
          ('platform_contract','read_grease_trap_principal_auth_state_v1'),
          ('grease_trap_contract','invalidate_principal_sessions_v1'))
        ORDER BY n.nspname,p.proname`)
    ).rows;
    const grant = contracts.find((row) => row.schema === "orgmaster_contract");
    const state = contracts.find((row) => row.schema === "platform_contract");
    const revoke = contracts.find(
      (row) => row.schema === "grease_trap_contract",
    );
    if (
      contracts.length !== 3 ||
      grant?.arguments !== "text, text" ||
      !grant.runtime_execute ||
      !grant.runtime_usage ||
      state?.arguments !== "text" ||
      !state.runtime_execute ||
      !state.runtime_usage ||
      revoke?.arguments !== "text" ||
      !revoke.platform_execute ||
      !revoke.platform_usage ||
      !revoke.orgmaster_execute ||
      !revoke.orgmaster_usage ||
      contracts.some((row) => row.public_execute)
    )
      throw new Error("GREASE_INSPECT_CONTRACT_NOT_READY");
    const schema = (
      await client.query<{
        column_count: number;
        audit_table: boolean;
        audit_trigger_count: number;
        audit_insert: boolean;
      }>(`SELECT
        (SELECT count(*)::int FROM information_schema.columns
          WHERE table_schema='grease_trap_core' AND table_name='sessions'
          AND column_name IN ('session_mode','case_access','identity_source','identity_issuer','persistence_mode')) AS column_count,
        to_regclass('grease_trap_core.case_activity') IS NOT NULL AS audit_table,
        (SELECT count(*)::int FROM pg_catalog.pg_trigger t
          WHERE t.tgrelid='grease_trap_core.cases'::regclass
          AND t.tgname='record_case_actor' AND NOT t.tgisinternal) AS audit_trigger_count,
        CASE WHEN to_regclass('grease_trap_core.case_activity') IS NOT NULL
          THEN has_table_privilege('jenfu_grease_trap_runtime',
            to_regclass('grease_trap_core.case_activity'),'INSERT')
          ELSE false END AS audit_insert`)
    ).rows[0];
    const scopeApplied = ledger.length >= 3;
    const persistentSessionsApplied = ledger.length === migrations.length;
    if (
      schema.column_count !==
        (persistentSessionsApplied ? 5 : scopeApplied ? 4 : 0) ||
      schema.audit_table !== scopeApplied ||
      schema.audit_trigger_count !== (scopeApplied ? 1 : 0) ||
      schema.audit_insert !== scopeApplied
    )
      throw new Error("GREASE_INSPECT_SCHEMA_LEDGER_DRIFT");
    return {
      schemaVersion: "grease-trap.release-inspect.v1",
      status: "PASS",
      readOnly: true,
      target,
      migrations: checks,
      pendingMigrations: checks
        .filter((row) => row.disposition === "PENDING")
        .map((row) => row.name),
      contracts,
      schema,
      // This inspection grants neither mutation authority nor capacity admission.
      releaseAuthority: false,
    };
  } finally {
    await client.query("ROLLBACK");
  }
}

export async function inspectRelease() {
  assertInspectEnvironment(process.env);
  // connectDatabase pins prod to the existing private IAM Cloud SQL target.
  const connection = await connectDatabase("migrator");
  try {
    const client = await connection.pool.connect();
    try {
      console.log(JSON.stringify(await inspectReleaseDatabase(client)));
    } finally {
      client.release();
    }
  } finally {
    await connection.close();
  }
}
