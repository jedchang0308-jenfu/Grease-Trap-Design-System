import type { CaseContext } from "@/application/cases/service-context";
import { platformRequest } from "@/infrastructure/data/platform-api";
import { AppProblem } from "@/application/problem";
import { getHistoricalCase } from "@/application/cases/history-service";
import {
  reportPreviewFromSnapshot,
  legacyIssuedReportPreview,
} from "@/application/reports/report-service";
import { REPORT_NUMBER_PLACEHOLDER } from "@/domain/report/types";

export function historicalReportFileName(caseNo: string, revisionNo: number) {
  const revision = String(revisionNo).padStart(2, "0");
  return `${caseNo}-R${revision}-REGENERATED.pdf`;
}

function missingSnapshotProblem() {
  return new AppProblem({
    code: "HISTORICAL_REPORT_NOT_AVAILABLE",
    title: "歷史版本沒有報告快照",
    userMessage: "此歷史版本未保存報告快照，無法重新產生報告。",
    retryable: false,
  });
}

export async function previewHistoricalReport(
  caseGroupId: string,
  revisionNo: number,
  context?: CaseContext,
) {
  if (!context && import.meta.env.VITE_APP_MODE === "platform")
    return platformRequest<HistoricalReportPreview>(
      `/api/cases/${caseGroupId}/revisions/${revisionNo}/report`,
    );
  const { revision } = await getHistoricalCase(
    caseGroupId,
    revisionNo,
    context,
  );
  if (revision.report_draft?.status === "LEGACY_ISSUED") {
    return legacyIssuedReportPreview(revision.report_draft, {
      version: revision.version,
      sourceRevisionNo: revision.revision_no,
    });
  }
  const snapshot = revision.report_draft?.snapshot;
  if (!snapshot) throw missingSnapshotProblem();
  return reportPreviewFromSnapshot(
    { ...snapshot, reportNumber: REPORT_NUMBER_PLACEHOLDER },
    {
      version: revision.version,
      exported: true,
      legacyIssued: revision.lifecycle_status === "ISSUED",
      sourceRevisionNo: revision.revision_no,
    },
    { historical: true },
  );
}

export type HistoricalReportPreview = ReturnType<
  typeof reportPreviewFromSnapshot<{
    version: number;
    exported: boolean;
    legacyIssued: boolean;
    sourceRevisionNo: number;
  }>
>;
