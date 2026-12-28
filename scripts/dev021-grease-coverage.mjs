import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { Pool } from "pg";

const root = resolve(
  process.env.GREASE_VERIFICATION_ROOT ??
    "output/local-data/dev021-combination",
);
const env = JSON.parse(
  await readFile(resolve(root, "integrated-env.json"), "utf8"),
);
const binding = JSON.parse(
  await readFile(resolve(root, "data-binding.json"), "utf8"),
);
const manifest = JSON.parse(
  await readFile(resolve(root, "manifest.json"), "utf8"),
);
const target = new URL(env.DATABASE_URL);
if (
  binding.mode !== "external" ||
  !["127.0.0.1", "localhost"].includes(binding.host) ||
  target.hostname !== binding.host ||
  target.port !== String(binding.port) ||
  target.pathname !== "/" + manifest.target.database
)
  throw new Error("Expected the coordinator's disposable target");
const hash = (value) => createHash("sha256").update(value).digest("hex");
const files = [
  "server/app.ts",
  "server/auth/session.ts",
  "server/auth/sso.ts",
  "server/db.ts",
  "server/local-host.ts",
  "server/cases/http.ts",
  "server/cases/postgres-case-store.ts",
  "src/application/cases/service-context.ts",
  "scripts/local-host.mjs",
  "db/migrations/001_cases.sql",
  "db/migrations/002_platform_sessions.sql",
  "db/migrations/003_session_scope_audit.sql",
  "db/migrations/004_local_persistent_sessions.sql",
  "db/migrations/005_case_operations.sql",
  "db/migrations/006_release_notice.sql",
  "db/migrations/007_case_operation_binding.sql",
  "db/migrations/008_platform_login_generation.sql",
  "db/local/standalone.sql",
];
const sources = Object.fromEntries(
  await Promise.all(
    files.map(async (file) => [file, hash(await readFile(resolve(file)))]),
  ),
);
const pool = new Pool({
  connectionString: env.DATABASE_URL,
  options: "-c role=jenfu_grease_trap_runtime",
  max: 1,
});
try {
  const functions = (
    await pool.query(
      "SELECT n.nspname||'.'||p.proname AS function_name,pg_get_functiondef(p.oid) AS definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('grease_trap_core','grease_trap_contract') ORDER BY function_name",
    )
  ).rows.map((row) => ({
    functionName: row.function_name,
    definitionSha256: hash(row.definition),
    hasUpstreamReference: /(?:orgmaster|platform)_contract\s*\./i.test(
      row.definition,
    ),
    hasDynamicExecution: /\bEXECUTE\s+(?:format|[a-z_$])/i.test(row.definition),
  }));
  const triggers = (
    await pool.query(
      "SELECT t.tgname AS name,n.nspname||'.'||c.relname AS relation,pn.nspname||'.'||p.proname AS function_name FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace pn ON pn.oid=p.pronamespace WHERE n.nspname='grease_trap_core' AND NOT t.tgisinternal ORDER BY relation,name",
    )
  ).rows;
  const relations = (
    await pool.query(
      "SELECT c.relname,c.relkind,c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='grease_trap_core' AND c.relkind IN ('r','v','m','f','p') ORDER BY c.relname",
    )
  ).rows;
  const expectedFunctions = new Set([
    "grease_trap_core.reject_revision_update",
    "grease_trap_core.record_case_actor",
    "grease_trap_core.revoke_local_person",
    "grease_trap_contract.invalidate_principal_sessions_v1",
  ]);
  const bounded =
    functions.length === expectedFunctions.size &&
    triggers.length === 3 &&
    functions.every(
      (row) =>
        expectedFunctions.has(row.functionName) &&
        !row.hasUpstreamReference &&
        !row.hasDynamicExecution,
    ) &&
    triggers.every((row) => expectedFunctions.has(row.function_name)) &&
    relations.every((row) => row.relkind === "r" && !row.relrowsecurity);
  const report = {
    sources,
    functions,
    triggers,
    relations,
    boundedOwnDatabaseHelpers: bounded,
    runtime:
      "single Node createServer process, no application cluster or worker_threads",
    serverHttpTransport:
      "global fetch in server/auth/sso.ts, local branch exchanges once at the pinned broker",
    localDatabaseTransport:
      "pg Pool, at most two connections, every Client.query shares the patched prototype",
    explicitUpstreamReaders: [
      "orgmaster_contract.read_grease_trap_grant_v1",
      "platform_contract.read_grease_trap_principal_auth_state_v1",
    ],
    ordinaryCommands:
      "PostgresCaseStore direct own tables and the bounded triggers above",
    excludedPaths: [
      "production Cloud SQL connector and metadata service branch",
      "Firebase browser implementation, server commands pass an explicit CaseContext",
    ],
    statisticsSetting: (await pool.query("SHOW track_functions")).rows[0]
      .track_functions,
    conclusion: bounded
      ? "source-bound coverage supports counting the explicit driver readers, native SSO fetch and local statements"
      : "coverage incomplete, inspect the changed database helpers before claiming upstream zero",
  };
  await writeFile(
    resolve(root, "source-coverage.json"),
    JSON.stringify(report, null, 2) + "\n",
    { mode: 0o600 },
  );
  console.log(
    JSON.stringify(
      {
        sources,
        functions,
        triggers,
        boundedOwnDatabaseHelpers: bounded,
        statisticsSetting: report.statisticsSetting,
      },
      null,
      2,
    ),
  );
  if (!bounded) process.exitCode = 1;
} finally {
  await pool.end();
}
