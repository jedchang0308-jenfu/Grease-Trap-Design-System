import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { canonicalJson } from "../src/domain/shared/canonical";
import {
  decodeCase,
  encodeCase,
  type CaseDocument,
  type CaseRecord,
} from "../src/infrastructure/data/case-store";
import { PostgresCaseStore } from "./cases/postgres-case-store";

const digest = (value: string | Uint8Array) =>
  createHash("sha256").update(value).digest("hex");
const instant = z.string().datetime();
const objectValue = z.record(z.string(), z.unknown());
const snapshotCase = z
  .object({
    id: z.string().uuid(),
    caseGroupId: z.string().uuid(),
    caseNo: z.string(),
    revisionNo: z.number().int().positive(),
    customer: z.string(),
    location: z.string(),
    title: z.string(),
    purpose: z.string(),
    taskCode: z.string(),
    mode: z.string(),
    lifecycleStatus: z.string(),
    calculationStatus: z.string(),
  })
  .strict();
const run = z
  .object({
    id: z.string(),
    track: z.string(),
    methodCode: z.string(),
    semantics: z.string(),
    inputHash: z.string(),
    raw: z.record(z.string(), z.string().nullable()),
    adopted: z.record(z.string(), z.string().nullable()),
    ruleSet: z
      .object({
        code: z.string(),
        version: z.string(),
        checksum: z.string(),
        sourceCode: z.string(),
        sourceTitle: z.string(),
        sourceHash: z.string(),
      })
      .strict(),
    steps: z.array(
      z
        .object({
          sequence: z.number(),
          formulaCode: z.string(),
          expression: z.string(),
          substitution: z.string(),
          result: z.string(),
          unit: z.string(),
          sourceRef: z.string(),
        })
        .strict(),
    ),
    warnings: z.array(
      z
        .object({
          code: z.string(),
          severity: z.string(),
          message: z.string(),
          details: z.unknown(),
        })
        .strict(),
    ),
  })
  .strict();
const assessment = z
  .object({
    track: z.enum(["CURRENT_QG", "LEGACY_QV"]),
    status: z.enum(["CALCULATED", "INSUFFICIENT_DATA", "INVALID", "ERROR"]),
    requiredFields: z.array(z.string()),
    missingFields: z.array(z.string()),
    errors: z.array(z.string()),
    ruleSetVersion: z.string(),
    releaseRelevance: z.string(),
    assessedAt: instant,
  })
  .strict();
const override = z
  .object({
    id: z.string(),
    resultPath: z.string(),
    beforeValue: z.unknown(),
    afterValue: z.unknown(),
    reason: z.string(),
    evidence: z.string(),
    status: z.literal("APPROVED"),
    requestedBy: z.string(),
    approvedBy: z.string(),
    createdAt: instant,
  })
  .strict();
const snapshot = z
  .object({
    schemaVersion: z.literal("1.0"),
    reportNumber: z.string(),
    case: snapshotCase,
    inputs: z.unknown(),
    assessments: z.array(
      z
        .object({
          track: z.string(),
          status: z.string(),
          missingFields: z.array(z.string()),
          errors: z.array(z.string()),
          releaseRelevance: z.string(),
        })
        .strict(),
    ),
    runs: z.array(run),
    overrides: z.array(
      z
        .object({
          resultPath: z.string(),
          beforeValue: z.unknown(),
          afterValue: z.unknown(),
          reason: z.string(),
          evidence: z.string(),
          requestedBy: z.string(),
          approvedBy: z.string(),
        })
        .strict(),
    ),
    actors: z.object({ preparedBy: z.string(), issuedBy: z.string() }).strict(),
    limitation: z.string(),
  })
  .strict();
const report = z
  .object({
    id: z.string().uuid(),
    caseGroupId: z.string().uuid(),
    revisionNo: z.number().int().positive(),
    reportNumber: z.string(),
    snapshotHash: z.string().regex(/^[a-f0-9]{64}$/),
    status: z.literal("ISSUED"),
    snapshot,
    createdBy: z.string(),
    issuedBy: z.string(),
    issuedAt: instant,
    storagePath: z.string().nullable(),
  })
  .strict();
const legacyCase = z
  .object({
    id: z.string().uuid(),
    case_group_id: z.string().uuid(),
    case_no: z
      .string()
      .regex(/^GTC-(?:[0-9]{6}-(?:0[1-9]|[1-9][0-9])|[0-9]{8}-[0-9]{6})$/),
    revision_no: z.number().int().min(1).max(10000),
    customer: z.string(),
    location: z.string(),
    title: z.string(),
    purpose: z.string(),
    dining_type: z.string().nullable(),
    task_code: z.string(),
    mode: z.string(),
    lifecycle_status: z.string(),
    calculation_status: z.string().nullable(),
    input_payload: z
      .object({
        currentInputs: objectValue.optional(),
        legacyInputs: objectValue.optional(),
      })
      .strict(),
    version: z.number().int().positive(),
    created_by: z.string(),
    created_by_name: z.string(),
    prepared_by: z.string().nullable(),
    prepared_by_name: z.string().nullable(),
    issued_by: z.string().nullable(),
    issued_by_name: z.string().nullable(),
    created_at: instant,
    updated_at: instant,
    calculations: z.array(run.extend({ createdAt: instant }).strict()),
    assessments: z.array(assessment),
    overrides: z.array(override),
    reports: z.array(report),
    latestReportId: z.string().uuid().nullable(),
    calculationRequests: z.record(z.string(), objectValue),
  })
  .strict();
const sourceSchema = z
  .object({
    schemaVersion: z.literal(1),
    savedAt: instant,
    cases: z.array(legacyCase),
    reports: z.array(report),
  })
  .strict();
const FORMAT = "grease-trap.legacy-json-import.v1" as const;
function fail(code: string): never {
  throw new Error("LEGACY_JSON_IMPORT_" + code);
}

export interface LegacyJsonImportPlan {
  format: typeof FORMAT;
  sourceSha256: string;
  sourceText: string;
  planSha256: string;
  caseCount: number;
  reportCount: number;
  documents: CaseDocument[];
  counterMaxima: Record<string, number>;
}

/** Pure validation and lossless projection. The original source is never written. */
export function prepareLegacyJsonImport(
  bytes: Uint8Array,
  expectedSourceSha256: string,
): LegacyJsonImportPlan {
  const sourceSha256 = digest(bytes);
  if (
    !/^[a-f0-9]{64}$/.test(expectedSourceSha256) ||
    sourceSha256 !== expectedSourceSha256
  )
    fail("SOURCE_HASH_MISMATCH");
  let source: z.infer<typeof sourceSchema>, sourceText: string;
  try {
    sourceText = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    source = sourceSchema.parse(JSON.parse(sourceText));
  } catch (error) {
    throw Object.assign(new Error("LEGACY_JSON_IMPORT_SOURCE_SCHEMA_INVALID"), {
      issues:
        error instanceof z.ZodError
          ? error.issues.map((issue) => ({
              path: issue.path.join("."),
              code: issue.code,
              expected: "expected" in issue ? issue.expected : undefined,
            }))
          : undefined,
    });
  }
  const reports = new Map(source.reports.map((r) => [r.id, r]));
  if (reports.size !== source.reports.length) fail("DUPLICATE_REPORT");
  for (const key of ["id", "case_group_id", "case_no"] as const)
    if (new Set(source.cases.map((c) => c[key])).size !== source.cases.length)
      fail("DUPLICATE_CASE_IDENTITY");
  const referenced = new Set<string>(),
    counterMaxima: Record<string, number> = {};
  const documents = source.cases.map((rawCase) => {
    for (const r of rawCase.reports) {
      const global = reports.get(r.id);
      if (
        !global ||
        referenced.has(r.id) ||
        canonicalJson(global) !== canonicalJson(r) ||
        r.caseGroupId !== rawCase.case_group_id ||
        r.revisionNo !== rawCase.revision_no ||
        r.snapshot.case.id !== rawCase.id ||
        r.snapshot.case.caseGroupId !== rawCase.case_group_id ||
        r.snapshot.case.caseNo !== rawCase.case_no ||
        r.snapshot.case.revisionNo !== rawCase.revision_no ||
        r.reportNumber !== r.snapshot.reportNumber
      )
        fail("REPORT_REFERENCE_INVALID");
      if (r.snapshotHash !== digest(canonicalJson(r.snapshot)))
        fail("REPORT_SNAPSHOT_HASH_MISMATCH");
      referenced.add(r.id);
    }
    const selected = rawCase.reports.find(
      (r) => r.id === rawCase.latestReportId,
    );
    if (
      (rawCase.reports.length > 0 && !selected) ||
      (rawCase.reports.length === 0 && rawCase.latestReportId !== null) ||
      (rawCase.lifecycle_status === "ISSUED" && !selected)
    )
      fail("LATEST_REPORT_INVALID");
    const record: CaseRecord = {
      ...rawCase,
      report_draft: selected ? { ...selected, status: "LEGACY_ISSUED" } : null,
      legacy_import: {
        format: FORMAT,
        sourceSha256,
        sourceSavedAt: source.savedAt,
        rawCase: structuredClone(rawCase),
        sourceReports: rawCase.reports.map((r) =>
          structuredClone(reports.get(r.id)!),
        ),
      },
    };
    const numbered = /^GTC-([0-9]{6})-([0-9]{2})$/.exec(record.case_no);
    // The old YYYYMMDD/six-digit namespace cannot collide with native YYMMDD/two-digit numbering.
    if (numbered)
      counterMaxima[numbered[1]] = Math.max(
        counterMaxima[numbered[1]] ?? 0,
        Number(numbered[2]),
      );
    return encodeCase(record);
  });
  if (referenced.size !== reports.size) fail("ORPHAN_REPORT");
  const payload = {
    format: FORMAT,
    sourceSha256,
    caseCount: documents.length,
    reportCount: reports.size,
    documents,
    counterMaxima,
  };
  return { ...payload, sourceText, planSha256: digest(canonicalJson(payload)) };
}

export interface LegacyJsonImportResult {
  sourceSha256: string;
  planSha256: string;
  caseCount: number;
  reportCount: number;
  inserted: number;
  reused: number;
  dryRun: boolean;
  counterMaxima: Record<string, number>;
}

/** Caller owns BEGIN/COMMIT. A savepoint rolls back this entire batch on any failure. */
export function legacyImportTargetAllowed(
  target: {
    database: string;
    address: string | null;
    marker: string | null;
    migrator: boolean;
  },
  env: NodeJS.ProcessEnv = process.env,
) {
  let ciService = false;
  if (
    env.CI === "true" &&
    env.GITHUB_ACTIONS === "true" &&
    target.database === "jenfu_local_legacy_import_ci"
  ) {
    try {
      const url = new URL(env.LEGACY_IMPORT_TEST_DATABASE_URL ?? "");
      ciService =
        url.hostname === "127.0.0.1" &&
        url.port === "5432" &&
        url.pathname === "/jenfu_local_legacy_import_ci" &&
        url.username === "postgres";
    } catch {
      /* No CI qualification. */
    }
  }
  return (
    /^jenfu_local_[a-z0-9_]+$/.test(target.database) &&
    (["127.0.0.1", "::1"].includes(target.address ?? "") || ciService) &&
    target.marker?.startsWith("jenfu.local-principal-bootstrap.v1:") === true &&
    target.migrator
  );
}

export async function applyLegacyJsonImport(
  client: PoolClient,
  plan: LegacyJsonImportPlan,
  options: { expectedSourceSha256: string; apply?: boolean },
): Promise<LegacyJsonImportResult> {
  const verified = prepareLegacyJsonImport(
    new TextEncoder().encode(plan.sourceText),
    options.expectedSourceSha256,
  );
  if (
    verified.planSha256 !== plan.planSha256 ||
    canonicalJson(verified.documents) !== canonicalJson(plan.documents) ||
    canonicalJson(verified.counterMaxima) !== canonicalJson(plan.counterMaxima)
  )
    fail("PLAN_CHANGED");
  const target = (
    await client.query<{
      database: string;
      address: string | null;
      marker: string | null;
      migrator: boolean;
    }>(
      `SELECT current_database() AS database,host(inet_server_addr()) AS address,
      (SELECT shobj_description(oid,'pg_database') FROM pg_database WHERE datname=current_database()) AS marker,
      pg_has_role(SESSION_USER,'jenfu_grease_trap_migrator','MEMBER') AS migrator`,
    )
  ).rows[0];
  if (!target || !legacyImportTargetAllowed(target)) fail("TARGET_REJECTED");
  const apply = options.apply === true;
  if (apply) await client.query("SAVEPOINT grease_legacy_json_import");
  try {
    if (apply) {
      await client.query(
        "LOCK TABLE grease_trap_core.case_number_counters IN SHARE ROW EXCLUSIVE MODE",
      );
      await client.query(
        "LOCK TABLE grease_trap_core.cases IN SHARE ROW EXCLUSIVE MODE",
      );
    }
    const groups = verified.documents.map((d) => d.caseGroupId),
      numbers = verified.documents.map((d) => d.caseNo),
      ids = verified.documents.map((d) => d.id);
    const existing = (
      await client.query<{ document: unknown }>(
        `SELECT document FROM grease_trap_core.cases
      WHERE case_group_id=ANY($1::uuid[]) OR case_no=ANY($2::text[]) OR document->>'id'=ANY($3::text[])`,
        [groups, numbers, ids],
      )
    ).rows;
    const wanted = new Map(verified.documents.map((d) => [d.caseGroupId, d])),
      seen = new Set<string>();
    for (const row of existing) {
      let document: CaseDocument;
      try {
        document = encodeCase(decodeCase(row.document));
      } catch {
        fail("EXISTING_CASE_INVALID");
      }
      const expected = wanted.get(document.caseGroupId);
      if (
        !expected ||
        seen.has(document.caseGroupId) ||
        canonicalJson(document) !== canonicalJson(expected)
      )
        fail("EXISTING_CASE_CONFLICT");
      seen.add(document.caseGroupId);
    }
    const counters = (
      await client.query<{ number_date: string; last_number: number }>(
        "SELECT number_date,last_number FROM grease_trap_core.case_number_counters WHERE number_date=ANY($1::text[])",
        [Object.keys(verified.counterMaxima)],
      )
    ).rows;
    const currentCounters = new Map(
      counters.map((r) => [r.number_date.trim(), r.last_number]),
    );
    const missing = verified.documents.filter((d) => !seen.has(d.caseGroupId));
    if (apply) {
      for (const d of missing)
        await client.query(
          `INSERT INTO grease_trap_core.cases(case_group_id,case_no,revision_no,version,updated_at,document) VALUES($1,$2,$3,$4,$5,$6)`,
          [d.caseGroupId, d.caseNo, d.revisionNo, d.version, d.updatedAt, d],
        );
      for (const [date, max] of Object.entries(verified.counterMaxima))
        if ((currentCounters.get(date) ?? 0) < max)
          await client.query(
            `INSERT INTO grease_trap_core.case_number_counters(number_date,last_number) VALUES($1,$2)
        ON CONFLICT(number_date) DO UPDATE SET last_number=GREATEST(grease_trap_core.case_number_counters.last_number,EXCLUDED.last_number)`,
            [date, max],
          );
      const store = new PostgresCaseStore(client);
      for (const expected of verified.documents) {
        const actual = encodeCase(await store.get(expected.caseGroupId));
        if (canonicalJson(actual) !== canonicalJson(expected))
          fail("READBACK_MISMATCH");
      }
      const actualCounters = (
        await client.query<{ number_date: string; last_number: number }>(
          "SELECT number_date,last_number FROM grease_trap_core.case_number_counters WHERE number_date=ANY($1::text[])",
          [Object.keys(verified.counterMaxima)],
        )
      ).rows;
      for (const [date, max] of Object.entries(verified.counterMaxima))
        if (
          !actualCounters.some(
            (r) => r.number_date.trim() === date && r.last_number >= max,
          )
        )
          fail("COUNTER_READBACK_MISMATCH");
      await client.query("RELEASE SAVEPOINT grease_legacy_json_import");
    }
    return {
      sourceSha256: verified.sourceSha256,
      planSha256: verified.planSha256,
      caseCount: verified.caseCount,
      reportCount: verified.reportCount,
      inserted: apply ? missing.length : 0,
      reused: seen.size,
      dryRun: !apply,
      counterMaxima: verified.counterMaxima,
    };
  } catch (error) {
    if (apply) {
      await client.query("ROLLBACK TO SAVEPOINT grease_legacy_json_import");
      await client.query("RELEASE SAVEPOINT grease_legacy_json_import");
    }
    throw error;
  }
}
