import type { PoolClient } from "pg";
import { expect, it, vi } from "vitest";
import {
  assertInspectEnvironment,
  inspectReleaseDatabase,
} from "../../server/inspect";

const checksums = [
  [
    "001_cases.sql",
    "a45fdf31f189cb7613d7447fc3dee3787723821f94ff685b3c784418b731a60a",
  ],
  [
    "002_platform_sessions.sql",
    "be4b85e3902d58aaf52ee66e08ef6f110eaead32c6cfb515fdeaf385087cffaf",
  ],
  [
    "003_session_scope_audit.sql",
    "7f0ea72432ffefcb5d2f91497874780da4e74d8328c9b80447bd679f36eb24b6",
  ],
  [
    "004_local_persistent_sessions.sql",
    "16bf487578b873b71efce6f6bbc555da4bf54bc36c75fa596492fb865d9b2b3a",
  ],
  [
    "005_case_operations.sql",
    "eeb61060df3bc13b0bc4f60e9d9cc343f40542c2c6fd6fa22f537e1235928915",
  ],
  [
    "006_release_notice.sql",
    "6de2a6f943f38a632eb2c75dca0c4a882e4248f828538d5686e16d1868cbd4a6",
  ],
  [
    "007_case_operation_binding.sql",
    "d7f4961c4d9f3598aa4391aa303c09ad15b952c1d5f600e30290119fe621935e",
  ],
  [
    "008_platform_login_generation.sql",
    "130eb355876436e5560c7704faa8a18a93e2fd04f39349502352bb48f3c5a7bc",
  ],
].map(([name, sha256]) => ({ name, sha256 }));
const target = {
  database: "jenfu_prod",
  login: "grease-trap-prod-migrator@jenfu-platform-prod.iam",
  role: "jenfu_grease_trap_migrator",
  read_only: "on",
  server_version: "170010",
};
const contracts = [
  {
    schema: "orgmaster_contract",
    name: "read_grease_trap_grant_v1",
    arguments: "text, text",
  },
  {
    schema: "platform_contract",
    name: "read_grease_trap_principal_auth_state_v1",
    arguments: "text",
  },
  {
    schema: "platform_contract",
    name: "login_active_v1",
    arguments: "text, bigint, text",
  },
  {
    schema: "grease_trap_contract",
    name: "invalidate_principal_sessions_v1",
    arguments: "text",
  },
].map((row) => ({
  ...row,
  runtime_execute: true,
  runtime_usage: true,
  platform_execute: true,
  platform_usage: true,
  orgmaster_execute: true,
  orgmaster_usage: true,
  public_execute: false,
}));
function fixture(applied = 2) {
  const data = {
    target: { ...target },
    ledger: structuredClone(checksums.slice(0, applied)),
    contracts: structuredClone(contracts),
    schema: {
      column_count: applied >= 4 ? 5 : applied >= 3 ? 4 : 0,
      audit_table: applied >= 3,
      audit_trigger_count: applied >= 3 ? 1 : 0,
      audit_insert: applied >= 3,
    },
  };
  const query = vi.fn(async (sql: string) => {
    if (sql.includes("current_database()")) return { rows: [data.target] };
    if (sql.includes("SELECT name,sha256")) return { rows: data.ledger };
    if (sql.includes("pg_catalog.pg_proc")) return { rows: data.contracts };
    if (sql.includes("AS column_count")) return { rows: [data.schema] };
    return { rows: [] };
  });
  return { data, query, client: { query } as unknown as PoolClient };
}

it("admits only the existing production migration job, without local or service overrides", () => {
  const env = {
    GREASE_TRAP_ENVIRONMENT: "prod",
    CLOUD_RUN_JOB: "grease-trap-prod-migrate",
  };
  expect(() => assertInspectEnvironment(env)).not.toThrow();
  for (const change of [
    { GREASE_TRAP_ENVIRONMENT: "local" },
    { CLOUD_RUN_JOB: "another-job" },
    { CLOUD_RUN_JOB: "" },
    { K_SERVICE: "grease-trap-prod" },
    { DATABASE_URL: "postgresql://127.0.0.1/jenfu_prod" },
    { GOOGLE_CLOUD_PROJECT: "jenfu-platform-nonprod" },
  ])
    expect(() => assertInspectEnvironment({ ...env, ...change })).toThrow(
      "GREASE_INSPECT_ENVIRONMENT_INVALID",
    );
});

it.each([2, 3, 4, 5, 6, 7, 8])(
  "inspects a legal migration prefix (migration count=%s), always rolling back",
  async (migrationCount) => {
    const f = fixture(migrationCount);
    const result = await inspectReleaseDatabase(f.client);
    expect(result.readOnly).toBe(true);
    expect(result.releaseAuthority).toBe(false);
    expect(result.pendingMigrations).toEqual(
      checksums.slice(migrationCount).map((row) => row.name),
    );
    expect(f.query.mock.calls[0][0]).toBe(
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
    );
    expect(f.query.mock.calls.at(-1)![0]).toBe("ROLLBACK");
    expect(JSON.stringify(result)).not.toMatch(
      /token_hash|principal_id|case_group_id/,
    );
  },
);

it.each([
  { database: "another_database" },
  { login: "another-login" },
  { role: "jenfu_grease_trap_runtime" },
  { read_only: "off" },
  { server_version: "180000" },
])(
  "rejects wrong database authority before reading the ledger: %j",
  async (change) => {
    const f = fixture();
    Object.assign(f.data.target, change);
    await expect(inspectReleaseDatabase(f.client)).rejects.toThrow(
      "GREASE_INSPECT_DATABASE_TARGET_INVALID",
    );
    expect(
      f.query.mock.calls.some(([sql]) => sql.includes("SELECT name,sha256")),
    ).toBe(false);
    expect(f.query.mock.calls.at(-1)![0]).toBe("ROLLBACK");
  },
);

it("rejects migration checksum, prefix, schema and contract drift without repairing them", async () => {
  const cases = [
    {
      change: (f: ReturnType<typeof fixture>) => {
        f.data.ledger[0].sha256 = "0".repeat(64);
      },
      code: "MIGRATION_CHECKSUM_DRIFT",
    },
    {
      change: (f: ReturnType<typeof fixture>) => {
        f.data.ledger.reverse();
      },
      code: "LEDGER_PREFIX_INVALID",
    },
    {
      change: (f: ReturnType<typeof fixture>) => {
        f.data.schema.audit_table = true;
      },
      code: "SCHEMA_LEDGER_DRIFT",
    },
    {
      change: (f: ReturnType<typeof fixture>) => {
        f.data.contracts[0].public_execute = true;
      },
      code: "CONTRACT_NOT_READY",
    },
    {
      change: (f: ReturnType<typeof fixture>) => {
        f.data.contracts[2].runtime_execute = false;
      },
      code: "CONTRACT_NOT_READY",
    },
    {
      change: (f: ReturnType<typeof fixture>) => {
        f.data.contracts[1].runtime_execute = false;
      },
      code: "CONTRACT_NOT_READY",
    },
  ];
  for (const entry of cases) {
    const f = fixture();
    entry.change(f);
    await expect(inspectReleaseDatabase(f.client)).rejects.toThrow(
      "GREASE_INSPECT_" + entry.code,
    );
    expect(f.query.mock.calls.at(-1)![0]).toBe("ROLLBACK");
    expect(
      f.query.mock.calls.every(([sql]) =>
        /^(BEGIN|SET LOCAL|SELECT|ROLLBACK)/.test(sql),
      ),
    ).toBe(true);
  }
});
