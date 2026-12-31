import { AppProblem } from "@/application/problem";
import { resolveCaseContext, type CaseContext } from "./service-context";
import { platformRequest } from "@/infrastructure/data/platform-api";
import type { CaseRecord } from "@/infrastructure/data/case-store";

export interface CaseHistoryList {
  current: CaseRecord;
  revisions: CaseRecord[];
  missingRevisionNos: number[];
  deleting: boolean;
}

function deletingProblem() {
  return new AppProblem({
    code: "CASE_DELETE_IN_PROGRESS",
    title: "案件刪除尚未完成",
    userMessage: "案件正在刪除中，歷史內容暫不顯示，請繼續刪除。",
    retryable: true,
  });
}

export function calculateMissingRevisionNos(
  current: CaseRecord,
  revisions: CaseRecord[],
) {
  if (current.revision_no <= 1) return [];
  const present = new Set<number>();
  for (const record of revisions) present.add(record.revision_no);
  const missing: number[] = [];
  for (let no = 1; no <= current.revision_no - 1; no++) {
    if (!present.has(no)) missing.push(no);
  }
  return missing;
}

export async function listCaseHistory(
  caseGroupId: string,
  context?: CaseContext,
): Promise<CaseHistoryList> {
  if (!context && import.meta.env.VITE_APP_MODE === "platform")
    return platformRequest<CaseHistoryList>(
      `/api/cases/${caseGroupId}/history`,
    );
  const { store: caseStore } = await resolveCaseContext(context);
  const current = await caseStore.get(caseGroupId);
  if (current.lifecycle_status === "DELETING") {
    return {
      current,
      revisions: [],
      missingRevisionNos: [],
      deleting: true,
    };
  }
  const revisions = await caseStore.listRevisions(caseGroupId);
  return {
    current,
    revisions,
    missingRevisionNos: calculateMissingRevisionNos(current, revisions),
    deleting: false,
  };
}

export async function getHistoricalCase(
  caseGroupId: string,
  revisionNo: number,
  context?: CaseContext,
) {
  if (!context && import.meta.env.VITE_APP_MODE === "platform")
    return platformRequest<{ current: CaseRecord; revision: CaseRecord }>(
      `/api/cases/${caseGroupId}/revisions/${revisionNo}`,
    );
  const { store: caseStore } = await resolveCaseContext(context);
  const current = await caseStore.get(caseGroupId);
  if (current.lifecycle_status === "DELETING") throw deletingProblem();
  const revision = await caseStore.getRevision(caseGroupId, revisionNo);
  if (
    revision.case_group_id !== caseGroupId ||
    revision.revision_no !== revisionNo
  ) {
    throw new AppProblem({
      code: "REVISION_DATA_CONFLICT",
      title: "歷史版本資料衝突",
      userMessage: "歷史版本資料與案件不一致，請通知管理者檢查資料。",
      retryable: false,
    });
  }
  return { current, revision };
}

export function historicalHasReportSnapshot(record: CaseRecord) {
  return Boolean(record.report_draft?.snapshot);
}
