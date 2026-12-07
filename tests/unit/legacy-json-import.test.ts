import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";
import {
  prepareLegacyJsonImport,
  applyLegacyJsonImport,
  legacyImportTargetAllowed,
} from "../../server/legacy-json-import";
import {
  decodeCase,
  encodeCase,
  type CaseDocument,
} from "../../src/infrastructure/data/case-store";
import { sha256 } from "../../src/domain/shared/canonical";
import { legacyIssuedReportPreview } from "../../src/application/reports/report-service";

function source(issued = false) {
  const id = "11111111-1111-4111-8111-111111111111",
    group = "22222222-2222-4222-8222-222222222222",
    reportId = "33333333-3333-4333-8333-333333333333";
  const stamp = "2026-10-01T01:02:03.000Z";
  const item = {
    id,
    case_group_id: group,
    case_no: "GTC-261001-09",
    revision_no: 1,
    customer: "Preserved",
    location: "TW",
    title: "Legacy case",
    purpose: "Fixture",
    dining_type: null,
    task_code: "T01_DINERS_TO_FLOW",
    mode: "CURRENT_QG",
    lifecycle_status: issued ? "ISSUED" : "DRAFT",
    calculation_status: issued ? "COMPLETE" : null,
    input_payload: {},
    version: 3,
    created_by: "legacy-user",
    created_by_name: "Legacy User",
    prepared_by: null,
    prepared_by_name: null,
    issued_by: issued ? "legacy-issuer" : null,
    issued_by_name: issued ? "Legacy Issuer" : null,
    created_at: stamp,
    updated_at: stamp,
    calculations: [],
    assessments: [],
    overrides: [],
    reports: [] as unknown[],
    latestReportId: issued ? reportId : null,
    calculationRequests: {
      "old-request": { fingerprint: "original", result: { version: 2 } },
    },
  };
  const report = {
    id: reportId,
    caseGroupId: group,
    revisionNo: 1,
    reportNumber: "OLD-REPORT-9",
    snapshotHash: "a".repeat(64),
    status: "ISSUED",
    createdBy: "legacy-user",
    issuedBy: "legacy-issuer",
    issuedAt: stamp,
    storagePath: "reports/original.pdf",
    snapshot: {
      schemaVersion: "1.0",
      reportNumber: "OLD-REPORT-9",
      case: {
        id,
        caseGroupId: group,
        caseNo: item.case_no,
        revisionNo: 1,
        customer: item.customer,
        location: item.location,
        title: item.title,
        purpose: item.purpose,
        taskCode: item.task_code,
        mode: item.mode,
        lifecycleStatus: "ISSUED",
        calculationStatus: "COMPLETE",
      },
      inputs: {},
      assessments: [],
      runs: [],
      overrides: [],
      actors: { preparedBy: "Legacy Preparer", issuedBy: "Legacy Issuer" },
      limitation: "Original limitation",
    },
  };
  report.snapshotHash = sha256(report.snapshot);
  if (issued) item.reports.push(structuredClone(report));
  return {
    schemaVersion: 1,
    savedAt: stamp,
    cases: [item],
    reports: issued ? [report] : [],
  };
}
function planFor(value = source()) {
  const bytes = Buffer.from(JSON.stringify(value));
  return prepareLegacyJsonImport(
    bytes,
    createHash("sha256").update(bytes).digest("hex"),
  );
}
class MemoryClient {
  cases = new Map<string, CaseDocument>();
  counters = new Map<string, number>();
  statements: string[] = [];
  failInsert = 0;
  inserts = 0;
  snapshot?: {
    cases: Map<string, CaseDocument>;
    counters: Map<string, number>;
  };
  async query(
    sql: string,
    values: unknown[] = [],
  ): Promise<{ rows: unknown[]; rowCount: number }> {
    this.statements.push(sql);
    const result = (rows: unknown[] = []) => ({ rows, rowCount: rows.length });
    if (sql.startsWith("SELECT current_database"))
      return result([
        {
          database: "jenfu_local_fixture",
          address: "127.0.0.1",
          marker: "jenfu.local-principal-bootstrap.v1:fixture",
          migrator: true,
        },
      ]);
    if (sql.startsWith("SAVEPOINT")) {
      this.snapshot = {
        cases: structuredClone(this.cases),
        counters: structuredClone(this.counters),
      };
      return result();
    }
    if (sql.startsWith("ROLLBACK TO")) {
      this.cases = structuredClone(this.snapshot!.cases);
      this.counters = structuredClone(this.snapshot!.counters);
      return result();
    }
    if (sql.startsWith("RELEASE")) {
      this.snapshot = undefined;
      return result();
    }
    if (sql.startsWith("LOCK TABLE")) return result();
    if (sql.startsWith("SELECT document")) {
      if (sql.includes("ANY(")) {
        const [groups, numbers, ids] = values as string[][];
        return result(
          [...this.cases.values()]
            .filter(
              (d) =>
                groups.includes(d.caseGroupId) ||
                numbers.includes(d.caseNo) ||
                ids.includes(d.id),
            )
            .map((document) => ({ document })),
        );
      }
      const document = this.cases.get(values[0] as string);
      return result(document ? [{ document }] : []);
    }
    if (sql.startsWith("SELECT number_date"))
      return result(
        [...this.counters]
          .filter(([date]) => (values[0] as string[]).includes(date))
          .map(([number_date, last_number]) => ({ number_date, last_number })),
      );
    if (sql.startsWith("INSERT INTO grease_trap_core.cases")) {
      if (++this.inserts === this.failInsert)
        throw Error("INJECTED_INSERT_FAILURE");
      const document = structuredClone(values[5]) as CaseDocument;
      this.cases.set(document.caseGroupId, document);
      return result();
    }
    if (sql.startsWith("INSERT INTO grease_trap_core.case_number_counters")) {
      const [date, n] = values as [string, number];
      this.counters.set(date, Math.max(this.counters.get(date) ?? 0, n));
      return result();
    }
    throw Error("Unexpected SQL: " + sql);
  }
  asClient() {
    return this as unknown as PoolClient;
  }
}

describe("legacy JSON preservation import", () => {
  it("preserves issued snapshot/hash/time/actor and all original opaque fields without inventing exports", () => {
    const original = source(true),
      plan = planFor(original),
      record = decodeCase(plan.documents[0]);
    expect(record.id).toBe(original.cases[0].id);
    expect(record.case_no).toBe("GTC-261001-09");
    expect(record.version).toBe(3);
    expect(record.legacy_import?.rawCase).toEqual(original.cases[0]);
    expect(record.legacy_import?.sourceReports).toEqual(original.reports);
    expect(record.report_draft).toEqual({
      ...original.reports[0],
      status: "LEGACY_ISSUED",
    });
    expect(record.report_draft).not.toHaveProperty("exportedAt");
    expect(record.report_draft?.snapshot.schemaVersion).toBe("1.0");
    expect(encodeCase(record)).toEqual(plan.documents[0]);
    expect(plan.counterMaxima).toEqual({ "261001": 9 });
    if (record.report_draft?.status !== "LEGACY_ISSUED")
      throw Error("Expected legacy report");
    const preview = legacyIssuedReportPreview(record.report_draft, {
      version: record.version,
    });
    expect(preview.snapshotHash).toBe(original.reports[0].snapshotHash);
    expect(preview.reportNumber).toBe("OLD-REPORT-9");
    expect(preview.html).toContain("舊系統已簽發紀錄，僅供查閱");
    expect(preview.html).toContain(original.reports[0].issuedAt);
    expect(preview.html).toContain(original.reports[0].snapshot.limitation);
    expect(preview.html).toContain(
      original.reports[0].snapshot.actors.issuedBy,
    );
    expect(preview.html).toContain("依歷史報告快照產生的預覽");
    expect(preview).not.toHaveProperty("exportedAt");
    expect(preview.exported).toBe(false);
  });
  it("preserves old eight-digit dates and six-digit numbers without forcing them into native 1..99 counters", () => {
    const original = source();
    original.cases[0].case_no = "GTC-20260717-261263";
    const plan = planFor(original);
    expect(decodeCase(plan.documents[0]).case_no).toBe("GTC-20260717-261263");
    expect(plan.counterMaxima).toEqual({});
  });
  it("validates every record and refuses unknown fields, bad source hashes, duplicates, or lost report mirrors", () => {
    const bytes = Buffer.from(JSON.stringify(source()));
    expect(() => prepareLegacyJsonImport(bytes, "0".repeat(64))).toThrow(
      "SOURCE_HASH_MISMATCH",
    );
    const extra = source();
    Object.assign(extra.cases[0], { unrecognized: "must not drop" });
    expect(() => planFor(extra)).toThrow("SOURCE_SCHEMA_INVALID");
    const duplicate = source();
    duplicate.cases.push(structuredClone(duplicate.cases[0]));
    expect(() => planFor(duplicate)).toThrow("DUPLICATE_CASE_IDENTITY");
    const mirror = source(true);
    (mirror.cases[0].reports[0] as { issuedBy: string }).issuedBy = "different";
    expect(() => planFor(mirror)).toThrow("REPORT_REFERENCE_INVALID");
    const tampered = source(true);
    tampered.reports[0].snapshotHash = "f".repeat(64);
    tampered.cases[0].reports[0] = structuredClone(tampered.reports[0]);
    expect(() => planFor(tampered)).toThrow("REPORT_SNAPSHOT_HASH_MISMATCH");
    const orphan = source(true);
    orphan.cases[0].reports = [];
    orphan.cases[0].latestReportId = null;
    orphan.cases[0].lifecycle_status = "DRAFT";
    expect(() => planFor(orphan)).toThrow("ORPHAN_REPORT");
  });
  it("defaults to dry run, then imports exact identifiers and replays without writes or lowering counters", async () => {
    const client = new MemoryClient(),
      plan = planFor();
    client.counters.set("261001", 12);
    const dry = await applyLegacyJsonImport(client.asClient(), plan, {
      expectedSourceSha256: plan.sourceSha256,
    });
    expect(dry.dryRun).toBe(true);
    expect(client.cases.size).toBe(0);
    expect(client.statements.some((s) => s.startsWith("INSERT"))).toBe(false);
    const first = await applyLegacyJsonImport(client.asClient(), plan, {
      apply: true,
      expectedSourceSha256: plan.sourceSha256,
    });
    expect(first.inserted).toBe(1);
    expect(first.reused).toBe(0);
    expect(client.counters.get("261001")).toBe(12);
    client.statements = [];
    const replay = await applyLegacyJsonImport(client.asClient(), plan, {
      apply: true,
      expectedSourceSha256: plan.sourceSha256,
    });
    expect(replay.reused).toBe(1);
    expect(replay.inserted).toBe(0);
    expect(client.statements.some((s) => s.startsWith("INSERT"))).toBe(false);
  });
  it("rejects changed existing documents before any batch writes", async () => {
    const client = new MemoryClient(),
      plan = planFor();
    client.cases.set(plan.documents[0].caseGroupId, {
      ...plan.documents[0],
      title: "Newer existing data",
    });
    await expect(
      applyLegacyJsonImport(client.asClient(), plan, {
        apply: true,
        expectedSourceSha256: plan.sourceSha256,
      }),
    ).rejects.toThrow("EXISTING_CASE_CONFLICT");
    expect(client.inserts).toBe(0);
    expect([...client.cases.values()][0].title).toBe("Newer existing data");
  });
  it("rolls back the whole batch and counters when a later insert fails", async () => {
    const input = source(),
      second = structuredClone(input.cases[0]);
    second.id = "44444444-4444-4444-8444-444444444444";
    second.case_group_id = "55555555-5555-4555-8555-555555555555";
    second.case_no = "GTC-261001-10";
    input.cases.push(second);
    const plan = planFor(input),
      client = new MemoryClient();
    client.failInsert = 2;
    await expect(
      applyLegacyJsonImport(client.asClient(), plan, {
        apply: true,
        expectedSourceSha256: plan.sourceSha256,
      }),
    ).rejects.toThrow("INJECTED_INSERT_FAILURE");
    expect(client.cases.size).toBe(0);
    expect(client.counters.size).toBe(0);
    expect(
      client.statements.some((s) => s.startsWith("ROLLBACK TO SAVEPOINT")),
    ).toBe(true);
  });
  it("revalidates the source and rejects a mutated plan before SQL", async () => {
    const plan = planFor(),
      client = new MemoryClient();
    plan.documents[0].caseNo = "GTC-261001-99";
    await expect(
      applyLegacyJsonImport(client.asClient(), plan, {
        apply: true,
        expectedSourceSha256: plan.sourceSha256,
      }),
    ).rejects.toThrow("PLAN_CHANGED");
    expect(client.statements).toEqual([]);
  });
});

it("limits Docker PG qualification to the exact disposable CI service without weakening daily guards", () => {
  const target = {
    database: "jenfu_local_legacy_import_ci",
    address: "172.17.0.2",
    marker: "jenfu.local-principal-bootstrap.v1:fixture",
    migrator: true,
  };
  const env = {
    CI: "true",
    GITHUB_ACTIONS: "true",
    LEGACY_IMPORT_TEST_DATABASE_URL:
      "postgresql://postgres@127.0.0.1:5432/jenfu_local_legacy_import_ci",
  };
  expect(legacyImportTargetAllowed(target, env)).toBe(true);
  for (const changed of [
    { CI: "false" },
    { GITHUB_ACTIONS: "false" },
    {
      LEGACY_IMPORT_TEST_DATABASE_URL:
        env.LEGACY_IMPORT_TEST_DATABASE_URL.replace(
          "127.0.0.1",
          "remote.example",
        ),
    },
    {
      LEGACY_IMPORT_TEST_DATABASE_URL:
        env.LEGACY_IMPORT_TEST_DATABASE_URL.replace(":5432", ":51870"),
    },
  ])
    expect(legacyImportTargetAllowed(target, { ...env, ...changed })).toBe(
      false,
    );
  for (const changed of [
    { database: "jenfu_prod" },
    { database: "jenfu_local_shared_daily" },
    { migrator: false },
    { marker: null },
  ])
    expect(legacyImportTargetAllowed({ ...target, ...changed }, env)).toBe(
      false,
    );
  expect(
    legacyImportTargetAllowed(
      { ...target, database: "jenfu_local_shared_daily", address: "127.0.0.1" },
      {},
    ),
  ).toBe(true);
});
