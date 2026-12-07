import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import {
  prepareLegacyJsonImport,
  applyLegacyJsonImport,
} from "../../server/legacy-json-import";
import { decodeCase } from "../../src/infrastructure/data/case-store";
import { PostgresCaseStore } from "../../server/cases/postgres-case-store";

const databaseUrl = process.env.LEGACY_IMPORT_TEST_DATABASE_URL;
function fixture() {
  const stamp = "2026-07-17T01:02:03.000Z";
  const first = {
    id: "11111111-1111-4111-8111-111111111111",
    case_group_id: "22222222-2222-4222-8222-222222222222",
    case_no: "GTC-20260717-261263",
    revision_no: 1,
    customer: "Native fixture",
    location: "Disposable DB",
    title: "Legacy import",
    purpose: "Verification",
    dining_type: null,
    task_code: "T01_DINERS_TO_FLOW",
    mode: "CURRENT_QG",
    lifecycle_status: "DRAFT",
    calculation_status: null,
    input_payload: {},
    version: 2,
    created_by: "legacy-owner",
    created_by_name: "Legacy Owner",
    prepared_by: null,
    prepared_by_name: null,
    issued_by: null,
    issued_by_name: null,
    created_at: stamp,
    updated_at: stamp,
    calculations: [],
    assessments: [],
    overrides: [],
    reports: [],
    latestReportId: null,
    calculationRequests: { original: { version: 1 } },
  };
  const second = {
    ...structuredClone(first),
    id: "44444444-4444-4444-8444-444444444444",
    case_group_id: "55555555-5555-4555-8555-555555555555",
    case_no: "GTC-260717-10",
  };
  const bytes = Buffer.from(
    JSON.stringify({
      schemaVersion: 1,
      savedAt: stamp,
      cases: [first, second],
      reports: [],
    }),
  );
  return prepareLegacyJsonImport(
    bytes,
    createHash("sha256").update(bytes).digest("hex"),
  );
}

describe.skipIf(!databaseUrl)(
  "legacy JSON native PostgreSQL transactions (dedicated disposable DB only)",
  () => {
    const pool = new Pool({ connectionString: databaseUrl, max: 1 });
    let client: PoolClient;
    let ready = false;
    beforeAll(async () => {
      client = await pool.connect();
      const facts = (
        await client.query(
          "SELECT current_database() database,host(inet_server_addr()) address,SESSION_USER owner",
        )
      ).rows[0];
      // GitHub's published loopback port reaches the disposable Docker service.
      const ciService =
        process.env.CI === "true" &&
        process.env.GITHUB_ACTIONS === "true" &&
        facts.database === "jenfu_local_legacy_import_ci" &&
        databaseUrl ===
          "postgresql://postgres@127.0.0.1:5432/jenfu_local_legacy_import_ci";
      if (
        !/^jenfu_local_legacy_import_[a-z0-9_]+$/.test(facts.database) ||
        (!["127.0.0.1", "::1"].includes(facts.address) && !ciService) ||
        facts.owner !== "postgres"
      )
        throw Error(
          "LEGACY_IMPORT_TEST_DATABASE_URL must be a dedicated disposable local postgres DB",
        );
      if (
        (
          await client.query(
            "SELECT to_regnamespace('grease_trap_core') present",
          )
        ).rows[0].present
      )
        throw Error(
          "Legacy import fixture must start empty; never reset a pre-existing schema",
        );
      await client.query(
        `COMMENT ON DATABASE "${facts.database}" IS 'jenfu.local-principal-bootstrap.v1:legacy-import-disposable'`,
      );
      await client.query(
        await readFile(
          new URL("../../db/local/foundation.sql", import.meta.url),
          "utf8",
        ),
      );
      await client.query("SET ROLE jenfu_grease_trap_migrator");
      try {
        await client.query(
          await readFile(
            new URL("../../db/migrations/001_cases.sql", import.meta.url),
            "utf8",
          ),
        );
        await client.query(
          await readFile(
            new URL(
              "../../db/local/003_legacy_case_number_compatibility.sql",
              import.meta.url,
            ),
            "utf8",
          ),
        );
      } finally {
        await client.query("RESET ROLE");
      }
      ready = true;
    });
    beforeEach(async () => {
      if (ready) await client.query("BEGIN");
    });
    afterEach(async () => {
      if (ready) await client.query("ROLLBACK");
    });
    afterAll(async () => {
      client?.release();
      await pool.end();
    });
    it("preserves native documents, replays idempotently and keeps the next native number above imported/existing counters", async () => {
      const plan = fixture();
      await client.query(
        "INSERT INTO grease_trap_core.case_number_counters VALUES('260717',40)",
      );
      const dry = await applyLegacyJsonImport(client, plan, {
        expectedSourceSha256: plan.sourceSha256,
      });
      expect(dry.dryRun).toBe(true);
      expect(
        (await client.query("SELECT count(*) FROM grease_trap_core.cases"))
          .rows[0].count,
      ).toBe("0");
      const applied = await applyLegacyJsonImport(client, plan, {
        apply: true,
        expectedSourceSha256: plan.sourceSha256,
      });
      expect(applied.inserted).toBe(2);
      const store = new PostgresCaseStore(client),
        rows = await store.list();
      expect(rows).toHaveLength(2);
      expect(
        rows.find((r) => r.case_no === "GTC-20260717-261263")?.legacy_import
          ?.sourceSha256,
      ).toBe(plan.sourceSha256);
      const replay = await applyLegacyJsonImport(client, plan, {
        apply: true,
        expectedSourceSha256: plan.sourceSha256,
      });
      expect(replay.inserted).toBe(0);
      expect(replay.reused).toBe(2);
      const fresh = decodeCase(plan.documents[1]);
      fresh.id = "66666666-6666-4666-8666-666666666666";
      fresh.case_group_id = "77777777-7777-4777-8777-777777777777";
      delete fresh.legacy_import;
      expect((await store.create(fresh)).case_no).toBe("GTC-260717-41");
    });
    it("rejects a changed existing row before inserting any other source case", async () => {
      const plan = fixture(),
        d = { ...plan.documents[0], title: "Existing newer title" };
      await client.query(
        "INSERT INTO grease_trap_core.cases(case_group_id,case_no,revision_no,version,updated_at,document) VALUES($1,$2,$3,$4,$5,$6)",
        [d.caseGroupId, d.caseNo, d.revisionNo, d.version, d.updatedAt, d],
      );
      await expect(
        applyLegacyJsonImport(client, plan, {
          apply: true,
          expectedSourceSha256: plan.sourceSha256,
        }),
      ).rejects.toThrow("EXISTING_CASE_CONFLICT");
      expect(
        (await client.query("SELECT document FROM grease_trap_core.cases"))
          .rows,
      ).toEqual([{ document: d }]);
    });
    it("rolls back all earlier inserts and counters after a later native SQL failure, leaving the outer transaction usable", async () => {
      const plan = fixture();
      await client.query(`CREATE FUNCTION grease_trap_core.test_import_failure() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.case_no='GTC-260717-10' THEN RAISE EXCEPTION 'IMPORT_FIXTURE_FAILURE';END IF;RETURN NEW;END$$;
    CREATE TRIGGER test_import_failure BEFORE INSERT ON grease_trap_core.cases FOR EACH ROW EXECUTE FUNCTION grease_trap_core.test_import_failure()`);
      await expect(
        applyLegacyJsonImport(client, plan, {
          apply: true,
          expectedSourceSha256: plan.sourceSha256,
        }),
      ).rejects.toThrow("IMPORT_FIXTURE_FAILURE");
      expect(
        (await client.query("SELECT count(*) FROM grease_trap_core.cases"))
          .rows[0].count,
      ).toBe("0");
      expect(
        (
          await client.query(
            "SELECT count(*) FROM grease_trap_core.case_number_counters",
          )
        ).rows[0].count,
      ).toBe("0");
      expect((await client.query("SELECT 1 AS alive")).rows[0].alive).toBe(1);
    });
  },
);
