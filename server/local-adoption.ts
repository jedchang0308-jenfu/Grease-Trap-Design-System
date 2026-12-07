import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { PoolClient } from "pg";

export const baselineFiles = [
  "db/local/foundation.sql",
  "db/migrations/001_cases.sql",
  "db/migrations/002_platform_sessions.sql",
];
export const baselineNames = ["001_cases.sql", "002_platform_sessions.sql"];
const schemas = ["grease_trap_core", "grease_trap_contract"];
export const baselineTables = [
  "case_number_counters",
  "case_revisions",
  "cases",
  "sessions",
];
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export async function baselineSourceHashes() {
  return Object.fromEntries(
    await Promise.all(
      baselineFiles.map(async (file) => [
        file,
        digest((await readFile(file, "utf8")).replaceAll("\r\n", "\n")),
      ]),
    ),
  );
}

/** Catalog-only evidence: row values and credentials never enter the fingerprint. */
export async function schemaSnapshot(client: Pick<PoolClient, "query">) {
  const query = async (sql: string) =>
    (await client.query(sql, [schemas])).rows;
  return {
    schemas: await query(
      `SELECT n.nspname name,pg_get_userbyid(n.nspowner) owner FROM pg_namespace n WHERE n.nspname=ANY($1) ORDER BY 1`,
    ),
    tables:
      await query(`SELECT n.nspname schema,c.relname name,pg_get_userbyid(c.relowner) owner,c.relrowsecurity rls,c.relforcerowsecurity force_rls
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=ANY($1) AND c.relkind IN ('r','p')
      AND c.relname NOT IN ('migration_ledger','local_schema_adoptions') ORDER BY 1,2`),
    columns:
      await query(`SELECT n.nspname schema,c.relname table_name,a.attname name,a.attnum position,format_type(a.atttypid,a.atttypmod) type,
      a.attnotnull not_null,pg_get_expr(d.adbin,d.adrelid) default_expression,a.attidentity identity,a.attgenerated generated
      FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
      WHERE n.nspname=ANY($1) AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped
      AND c.relname NOT IN ('migration_ledger','local_schema_adoptions') ORDER BY 1,2,4`),
    constraints:
      await query(`SELECT n.nspname schema,c.relname table_name,k.conname name,k.contype type,pg_get_constraintdef(k.oid,true) definition
      FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname=ANY($1) AND k.contype<>'n' AND c.relname NOT IN ('migration_ledger','local_schema_adoptions') ORDER BY 1,2,3`),
    indexes:
      await query(`SELECT n.nspname schema,t.relname table_name,c.relname name,pg_get_indexdef(c.oid) definition, i.indisvalid valid
      FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid JOIN pg_class t ON t.oid=i.indrelid JOIN pg_namespace n ON n.oid=t.relnamespace
      WHERE n.nspname=ANY($1) AND t.relname NOT IN ('migration_ledger','local_schema_adoptions') ORDER BY 1,2,3`),
    tablePrivileges:
      await query(`SELECT n.nspname schema,c.relname table_name,COALESCE(r.rolname,'PUBLIC') grantee,a.privilege_type privilege,a.is_grantable grantable
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl,acldefault('r',c.relowner))) a
      LEFT JOIN pg_roles r ON r.oid=a.grantee WHERE n.nspname=ANY($1) AND c.relkind IN ('r','p')
      AND c.relname NOT IN ('migration_ledger','local_schema_adoptions') ORDER BY 1,2,3,4`),
    functionPrivileges:
      await query(`SELECT n.nspname schema,p.proname name,pg_get_function_identity_arguments(p.oid) arguments,COALESCE(r.rolname,'PUBLIC') grantee,a.privilege_type privilege,a.is_grantable grantable
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) a
      LEFT JOIN pg_roles r ON r.oid=a.grantee WHERE n.nspname=ANY($1) ORDER BY 1,2,3,4,5`),
    functions:
      await query(`SELECT n.nspname schema,p.proname name,pg_get_function_identity_arguments(p.oid) arguments,pg_get_userbyid(p.proowner) owner,
      replace(pg_get_functiondef(p.oid),chr(13)||chr(10),chr(10)) definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname=ANY($1) ORDER BY 1,2,3`),
    triggers:
      await query(`SELECT n.nspname schema,c.relname table_name,t.tgname name,pg_get_triggerdef(t.oid,true) definition,t.tgenabled enabled
      FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname=ANY($1) AND NOT t.tgisinternal ORDER BY 1,2,3`),
  };
}
export function snapshotDifferences(
  expected: Awaited<ReturnType<typeof schemaSnapshot>>,
  actual: Awaited<ReturnType<typeof schemaSnapshot>>,
) {
  return Object.keys(expected).filter(
    (key) =>
      JSON.stringify(expected[key as keyof typeof expected]) !==
      JSON.stringify(actual[key as keyof typeof actual]),
  );
}

/** Same exact CI-service qualification used by the existing inspect fixture. */
export function isDisposableAdoptionService(
  target: { db: string },
  env: NodeJS.ProcessEnv,
) {
  if (
    env.CI !== "true" ||
    env.GITHUB_ACTIONS !== "true" ||
    target.db !== "grease_adoption_test"
  )
    return false;
  try {
    const url = new URL(env.DATABASE_URL ?? "");
    return (
      url.hostname === "127.0.0.1" &&
      url.port === "5432" &&
      url.pathname === "/grease_adoption_test" &&
      url.username === "postgres"
    );
  } catch {
    return false;
  }
}

/** Explicit local-only adoption records provenance; it never pretends old SQL ran. */
export async function adoptExistingBaseline(client: PoolClient) {
  if (
    process.env.GREASE_TRAP_ENVIRONMENT !== "local" ||
    process.env.K_SERVICE ||
    process.env.CLOUD_RUN_JOB
  )
    throw Error("Existing-schema adoption is local only.");
  const target = (
    await client.query(
      "SELECT current_database() db,host(inet_server_addr()) host",
    )
  ).rows[0];
  if (
    (target.host !== "127.0.0.1" &&
      !isDisposableAdoptionService(target, process.env)) ||
    !/^(grease_[a-z0-9_]+|jenfu_local_[a-z0-9_]+)$/.test(target.db)
  )
    throw Error("Existing-schema adoption requires a loopback local database.");
  const hashes = await baselineSourceHashes();
  const tracked = (
    await client.query(
      "SELECT name,sha256 FROM grease_trap_core.migration_ledger ORDER BY name",
    )
  ).rows;
  if (tracked.length) {
    for (const name of baselineNames)
      if (
        tracked.find((row) => row.name === name)?.sha256 !==
        hashes["db/migrations/" + name]
      )
        throw Error(
          "Existing migration ledger does not have an exact baseline.",
        );
    return;
  }
  const raw = await readFile("db/local/adoption-001-002.json", "utf8");
  const manifest = JSON.parse(raw);
  if (
    manifest.contract !== "grease.local-schema-baseline.v1" ||
    JSON.stringify(manifest.sources) !== JSON.stringify(hashes)
  )
    throw Error(
      "Adoption baseline source hashes changed. Regenerate on disposable PostgreSQL.",
    );
  for (const table of baselineTables)
    await client.query(
      `LOCK TABLE grease_trap_core.${table} IN SHARE ROW EXCLUSIVE MODE`,
    );
  const actual = await schemaSnapshot(client);
  const differences = snapshotDifferences(manifest.schema, actual);
  if (differences.length)
    throw Error(
      "Existing schema differs from source baseline: " + differences.join(", "),
    );
  const rows: Record<string, string> = {};
  for (const table of baselineTables)
    rows[table] = (
      await client.query(
        `SELECT count(*)::text count FROM grease_trap_core.${table}`,
      )
    ).rows[0].count;
  const id = randomUUID();
  await client.query(
    "ALTER TABLE grease_trap_core.migration_ledger ADD COLUMN IF NOT EXISTS origin text NOT NULL DEFAULT 'executed'",
  );
  await client.query(
    "CREATE TABLE IF NOT EXISTS grease_trap_core.local_schema_adoptions(id uuid PRIMARY KEY,receipt jsonb NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp())",
  );
  const receipt = {
    operation: "ADOPT_EXISTING",
    baselineManifestSha256: digest(raw.replaceAll("\r\n", "\n")),
    schemaSha256: digest(JSON.stringify(actual)),
    sources: hashes,
    retainedRows: rows,
    oldSqlExecuted: false,
  };
  await client.query(
    "INSERT INTO grease_trap_core.local_schema_adoptions(id,receipt) VALUES($1,$2)",
    [id, receipt],
  );
  for (const name of baselineNames)
    await client.query(
      "INSERT INTO grease_trap_core.migration_ledger(name,sha256,origin) VALUES($1,$2,'adopted-existing')",
      [name, hashes["db/migrations/" + name]],
    );
}
