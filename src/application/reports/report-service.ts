import {
  resolveCaseContext,
  type CaseContext,
} from "@/application/cases/service-context";
import { platformRequest } from "@/infrastructure/data/platform-api";
import { AppProblem } from "@/application/problem";
import { getLatestCase, mutateCase } from "@/application/cases/repository";
import { renderReportHtml } from "@/domain/report/html";
import { calculationTrackOrder } from "@/domain/rules/source-display";
import {
  REPORT_NUMBER_PLACEHOLDER,
  type ReportSnapshotData,
  type SnapshotRun,
} from "@/domain/report/types";
import { sha256 } from "@/domain/shared/canonical";
import type { CaseRecord, ReportDraft } from "@/infrastructure/data/case-store";

const previewableLifecycleStatuses = new Set([
  "CALCULATED",
  "REPORT_DRAFT",
  "IN_REVIEW",
  "REVIEWED",
  "ISSUED",
]);
const reportableCalculationStatuses = new Set([
  "COMPLETE",
  "COMPLETE_WITH_REMINDER",
]);

export async function previewReport(
  caseGroupId: string,
  context?: CaseContext,
) {
  if (!context && import.meta.env.VITE_APP_MODE === "platform")
    return platformRequest<ReportPreview>(
      `/api/cases/${caseGroupId}/reports/preview`,
    );
  const item = await getLatestCase(caseGroupId, context);
  if (
    !previewableLifecycleStatuses.has(item.lifecycle_status) ||
    !reportableCalculationStatuses.has(item.calculation_status ?? "")
  ) {
    throw new AppProblem({
      code: "REPORT_REQUIRES_CALCULATION",
      title: "報告草稿尚未可預覽",
      userMessage: "請先完成至少一軌有效計算，再建立報告草稿。",
      retryable: false,
    });
  }
  if (item.report_draft?.status === "LEGACY_ISSUED") {
    return legacyIssuedReportPreview(item.report_draft, {
      version: item.version,
    });
  }
  const snapshot = item.report_draft?.snapshot
    ? { ...item.report_draft.snapshot, reportNumber: REPORT_NUMBER_PLACEHOLDER }
    : buildSnapshot(item, "尚未匯出");
  return reportPreviewFromSnapshot(snapshot, {
    version: item.version,
    exported: Boolean(item.report_draft),
    legacyIssued: item.lifecycle_status === "ISSUED",
  });
}

export async function exportReportDraft(
  caseGroupId: string,
  expectedVersion: number,
  context?: CaseContext,
) {
  if (!context && import.meta.env.VITE_APP_MODE === "platform")
    return platformRequest<ReportExport>(
      `/api/cases/${caseGroupId}/reports/export`,
      { method: "POST", body: { expectedVersion } },
    );
  const { actor } = await resolveCaseContext(context);
  return mutateCase(
    caseGroupId,
    (item) => {
      if (item.lifecycle_status === "ISSUED") {
        throw new AppProblem({
          code: "LEGACY_ISSUED_READ_ONLY",
          title: "舊系統歷史資料僅供查閱",
          userMessage: "靜態版不會重新建立或覆寫舊系統歷史紀錄。",
          retryable: false,
        });
      }
      if (item.version !== expectedVersion) {
        throw new AppProblem({
          code: "STALE_CASE_VERSION",
          title: "共享案件已有新版本",
          userMessage: "案件已被更新，請重新載入報告草稿後再匯出。",
          retryable: true,
        });
      }
      if (
        !previewableLifecycleStatuses.has(item.lifecycle_status) ||
        !reportableCalculationStatuses.has(item.calculation_status ?? "")
      ) {
        throw new AppProblem({
          code: "REPORT_REQUIRES_CALCULATION",
          title: "目前不能匯出報告草稿",
          userMessage: "請先完成至少一軌有效計算。",
          retryable: false,
        });
      }

      const exportedAt = new Date().toISOString();
      const id = item.report_draft?.id ?? crypto.randomUUID();
      const reportNumber = REPORT_NUMBER_PLACEHOLDER;
      const snapshot = buildSnapshot(item, actor.displayName);
      const reportDraft = {
        id,
        reportNumber,
        snapshotHash: sha256(snapshot),
        status: "DRAFT_EXPORTED" as const,
        snapshot,
        createdBy: actor.id,
        exportedAt,
      };
      return {
        next: {
          ...item,
          lifecycle_status: "REPORT_DRAFT",
          report_draft: reportDraft,
          version: item.version + 1,
          updated_at: exportedAt,
        },
        result: reportPreviewFromSnapshot(snapshot, {
          ...reportDraft,
          caseVersion: item.version + 1,
        }),
      };
    },
    context,
  );
}

export function legacyIssuedReportPreview<T extends Record<string, unknown>>(
  report: Extract<ReportDraft, { status: "LEGACY_ISSUED" }>,
  metadata: T,
) {
  const options = {
    provenance: "LEGACY_ISSUED" as const,
    legacyIssuedAt: report.issuedAt,
    legacyIssuedBy: report.issuedBy,
  };
  const html = renderReportHtml(report.snapshot, "FORMAL", options);
  const referenceHtml = renderReportHtml(report.snapshot, "FORMAL", {
    ...options,
    includeReferenceCalculations: true,
  });
  return {
    ...metadata,
    historical: true,
    exported: false,
    legacyIssued: true,
    reportNumber: report.reportNumber,
    snapshotHash: report.snapshotHash,
    issuedAt: report.issuedAt,
    issuedBy: report.issuedBy,
    storagePath: report.storagePath,
    case: report.snapshot.case,
    assessments: report.snapshot.assessments,
    html,
    formalHtml: html,
    htmlWithReferenceCalculations: referenceHtml,
    formalHtmlWithReferenceCalculations: referenceHtml,
  };
}

export function reportPreviewFromSnapshot<T extends Record<string, unknown>>(
  snapshot: ReportSnapshotData,
  metadata: T,
  options: { historical?: boolean } = {},
) {
  const historical = options.historical === true;
  const formalSnapshot = {
    ...snapshot,
    reportNumber: snapshot.case.caseNo,
  };
  return {
    ...metadata,
    historical,
    reportNumber: REPORT_NUMBER_PLACEHOLDER,
    snapshotHash: sha256(snapshot),
    case: snapshot.case,
    assessments: snapshot.assessments,
    html: renderReportHtml(snapshot, "DRAFT", {
      provenance: historical ? "REGENERATED_HISTORY" : undefined,
    }),
    formalHtml: renderReportHtml(formalSnapshot, "FORMAL", {
      provenance: historical ? "REGENERATED_HISTORY" : undefined,
    }),
    htmlWithReferenceCalculations: renderReportHtml(snapshot, "DRAFT", {
      includeReferenceCalculations: true,
      provenance: historical ? "REGENERATED_HISTORY" : undefined,
    }),
    formalHtmlWithReferenceCalculations: renderReportHtml(
      formalSnapshot,
      "FORMAL",
      {
        includeReferenceCalculations: true,
        provenance: historical ? "REGENERATED_HISTORY" : undefined,
      },
    ),
  };
}

function buildSnapshot(
  item: CaseRecord,
  exportedBy: string,
): ReportSnapshotData {
  if (!item.calculations.length) {
    throw new AppProblem({
      code: "REPORT_MISSING_CALCULATION",
      title: "缺少計算紀錄",
      userMessage: "找不到可重現的計算紀錄，請重新計算。",
      retryable: false,
    });
  }
  const orderedCalculations = [
    ...calculationTrackOrder.flatMap((track) =>
      item.calculations.filter((run) => run.track === track),
    ),
    ...item.calculations.filter(
      (run) => !calculationTrackOrder.some((track) => track === run.track),
    ),
  ];
  const runs: SnapshotRun[] = orderedCalculations.map((run) => ({
    id: run.id,
    track: run.track,
    methodCode: run.methodCode,
    semantics: run.semantics,
    inputHash: run.inputHash,
    raw: run.raw,
    adopted: run.adopted,
    ruleSet: run.ruleSet,
    steps: run.steps,
    warnings: run.warnings,
  }));
  return {
    schemaVersion: "2.0",
    reportNumber: REPORT_NUMBER_PLACEHOLDER,
    case: {
      id: item.id,
      caseGroupId: item.case_group_id,
      caseNo: item.case_no,
      revisionNo: item.revision_no,
      customer: item.customer || "未提供",
      location: item.location || "未提供",
      title: item.title || item.case_no,
      purpose: item.purpose,
      taskCode: item.task_code,
      mode: item.mode,
      lifecycleStatus:
        item.lifecycle_status === "ISSUED" ? "ISSUED" : "REPORT_DRAFT",
      calculationStatus: item.calculation_status ?? "BLOCKED",
    },
    inputs: item.input_payload,
    assessments: item.assessments.map((assessment) => ({
      track: assessment.track,
      status: assessment.status,
      missingFields: assessment.missingFields,
      errors: assessment.errors,
      releaseRelevance: assessment.releaseRelevance,
    })),
    runs,
    overrides: item.overrides.map((override) => ({
      resultPath: override.resultPath,
      beforeValue: override.beforeValue,
      afterValue: override.afterValue,
      reason: override.reason,
      evidence: override.evidence,
      requestedBy: override.requestedBy,
      approvedBy: override.approvedBy,
    })),
    actors: {
      preparedBy: item.prepared_by_name ?? item.created_by_name,
      exportedBy,
    },
  };
}

export type ReportPreview = ReturnType<
  typeof reportPreviewFromSnapshot<{
    version: number;
    exported: boolean;
    legacyIssued: boolean;
  }>
>;
export type ReportExport = ReturnType<
  typeof reportPreviewFromSnapshot<{
    id: string;
    reportNumber: string;
    snapshotHash: string;
    status: "DRAFT_EXPORTED";
    snapshot: ReportSnapshotData;
    createdBy: string;
    exportedAt: string;
    caseVersion: number;
  }>
>;
