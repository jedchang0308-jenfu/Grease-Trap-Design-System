import type { PoolClient } from "pg";
import { AppProblem } from "../../src/application/problem";
import {
  decodeCase,
  encodeCase,
  type CaseMutator,
  type CaseRecord,
  type CaseStore,
} from "../../src/infrastructure/data/case-store";

const activeLifecycles = new Set([
  "DRAFT",
  "INPUT_READY",
  "CALCULATED",
  "REPORT_DRAFT",
]);

function problem(code: string, userMessage: string) {
  return new AppProblem({
    code,
    title: "案件操作未完成",
    userMessage,
    retryable: code === "STALE_CASE_VERSION",
  });
}

/** One instance per request; the HTTP boundary owns BEGIN/COMMIT/ROLLBACK. */
export class PostgresCaseStore implements CaseStore {
  constructor(private readonly client: PoolClient) {}

  async create(record: CaseRecord): Promise<CaseRecord> {
    const date = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "2-digit",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(record.created_at));
    const parts = Object.fromEntries(
      date.map(({ type, value }) => [type, value]),
    );
    const dateCode = `${parts.year}${parts.month}${parts.day}`;
    const counter = await this.client.query<{ last_number: number }>(
      `INSERT INTO grease_trap_core.case_number_counters (number_date, last_number) VALUES ($1, 1)
       ON CONFLICT (number_date) DO UPDATE SET last_number = grease_trap_core.case_number_counters.last_number + 1
       WHERE grease_trap_core.case_number_counters.last_number < 99 RETURNING last_number`,
      [dateCode],
    );
    if (!counter.rowCount)
      throw problem(
        "CASE_NUMBER_EXHAUSTED",
        "今日案件編號已達 99 筆，請隔日再建立案件。",
      );
    const next = {
      ...record,
      case_no: `GTC-${dateCode}-${String(counter.rows[0].last_number).padStart(2, "0")}`,
    };
    await this.client.query(
      `INSERT INTO grease_trap_core.cases (case_group_id, case_no, revision_no, version, updated_at, document) VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        next.case_group_id,
        next.case_no,
        next.revision_no,
        next.version,
        next.updated_at,
        encodeCase(next),
      ],
    );
    return structuredClone(next);
  }

  async list() {
    const result = await this.client.query<{ document: unknown }>(
      "SELECT document FROM grease_trap_core.cases ORDER BY updated_at DESC, case_group_id",
    );
    return result.rows.map(({ document }) => decodeCase(document));
  }

  async get(caseGroupId: string) {
    const result = await this.client.query<{ document: unknown }>(
      "SELECT document FROM grease_trap_core.cases WHERE case_group_id = $1 FOR UPDATE",
      [caseGroupId],
    );
    if (!result.rowCount)
      throw problem("CASE_NOT_FOUND", "找不到這筆共享案件，請返回案件清單。");
    return decodeCase(result.rows[0].document);
  }

  private async write(current: CaseRecord, next: CaseRecord) {
    if (
      next.case_group_id !== current.case_group_id ||
      next.case_no !== current.case_no ||
      next.version !== current.version + 1
    )
      throw new Error(
        "Case mutation must preserve group/number and increment version exactly once",
      );
    await this.client.query(
      `UPDATE grease_trap_core.cases SET revision_no=$2, version=$3, updated_at=$4, document=$5 WHERE case_group_id=$1 AND version=$6`,
      [
        current.case_group_id,
        next.revision_no,
        next.version,
        next.updated_at,
        encodeCase(next),
        current.version,
      ],
    );
  }

  async mutate<T>(caseGroupId: string, mutator: CaseMutator<T>) {
    const current = await this.get(caseGroupId);
    if (!activeLifecycles.has(current.lifecycle_status))
      throw problem("CASE_NOT_EDITABLE", "目前案件狀態不允許修改。");
    const mutation = mutator(structuredClone(current));
    if (
      mutation.next.id !== current.id ||
      mutation.next.revision_no !== current.revision_no
    )
      throw new Error("Only revision command may change revision identity");
    await this.write(current, mutation.next);
    return structuredClone(mutation.result);
  }

  async archiveCurrentAndMutate<T>(
    caseGroupId: string,
    expectedVersion: number,
    mutator: CaseMutator<T>,
  ) {
    const current = await this.get(caseGroupId);
    if (current.version !== expectedVersion)
      throw problem(
        "STALE_CASE_VERSION",
        "案件已有更新，請重新載入後再建立版本。",
      );
    if (!activeLifecycles.has(current.lifecycle_status))
      throw problem("CASE_NOT_EDITABLE", "目前案件狀態不允許建立新版本。");
    const mutation = mutator(structuredClone(current));
    if (
      mutation.next.revision_no !== current.revision_no + 1 ||
      mutation.next.id === current.id
    )
      throw new Error("Revision mutation must create exactly one new revision");
    await this.client.query(
      "INSERT INTO grease_trap_core.case_revisions (case_group_id, revision_no, record_id, document) VALUES ($1,$2,$3,$4)",
      [caseGroupId, current.revision_no, current.id, encodeCase(current)],
    );
    await this.write(current, mutation.next);
    return structuredClone(mutation.result);
  }

  async listRevisions(caseGroupId: string) {
    const result = await this.client.query<{ document: unknown }>(
      "SELECT document FROM grease_trap_core.case_revisions WHERE case_group_id=$1 ORDER BY revision_no DESC",
      [caseGroupId],
    );
    return result.rows.map(({ document }) => decodeCase(document));
  }

  async getRevision(caseGroupId: string, revisionNo: number) {
    const result = await this.client.query<{ document: unknown }>(
      "SELECT document FROM grease_trap_core.case_revisions WHERE case_group_id=$1 AND revision_no=$2",
      [caseGroupId, revisionNo],
    );
    if (!result.rowCount)
      throw problem("CASE_NOT_FOUND", "找不到這筆歷史版本。");
    return decodeCase(result.rows[0].document);
  }

  async beginDelete(caseGroupId: string, expectedVersion: number) {
    const current = await this.get(caseGroupId);
    if (current.version !== expectedVersion)
      throw problem("STALE_CASE_VERSION", "案件已有更新，請重新載入後再刪除。");
    if (!activeLifecycles.has(current.lifecycle_status))
      throw problem("CASE_NOT_DELETABLE", "目前案件狀態不允許刪除。");
    const next = {
      ...current,
      lifecycle_status: "DELETING",
      version: current.version + 1,
      updated_at: new Date().toISOString(),
    };
    await this.write(current, next);
    return next;
  }

  async purgeRevisions(caseGroupId: string) {
    const current = await this.get(caseGroupId);
    if (current.lifecycle_status !== "DELETING")
      throw problem("CASE_DELETE_NOT_STARTED", "案件尚未開始刪除。");
    // PostgreSQL clears immutable archives through the FK cascade in
    // finishDelete, within this request's transaction. Runtime receives no
    // direct DELETE permission on the archive table.
    return 0;
  }

  async finishDelete(caseGroupId: string) {
    const current = await this.get(caseGroupId);
    if (current.lifecycle_status !== "DELETING")
      throw problem("CASE_DELETE_NOT_STARTED", "案件尚未開始刪除。");
    await this.client.query(
      "DELETE FROM grease_trap_core.cases WHERE case_group_id=$1",
      [caseGroupId],
    );
  }

  async delete(): Promise<void> {
    throw new Error("Use the version-checked case group deletion command");
  }
}
