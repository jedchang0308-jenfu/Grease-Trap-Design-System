import type { PoolClient } from "pg";
import { z } from "zod";
import { calculateCase } from "../../src/application/cases/calculation-service";
import {
  listCaseHistory,
  getHistoricalCase,
} from "../../src/application/cases/history-service";
import {
  createCase,
  listCases,
  getLatestCase,
  deleteCaseGroup,
} from "../../src/application/cases/repository";
import { createRevision } from "../../src/application/cases/revision-service";
import { createCaseSchema } from "../../src/application/cases/schemas";
import type {
  CaseActor,
  CaseContext,
} from "../../src/application/cases/service-context";
import {
  previewReport,
  exportReportDraft,
} from "../../src/application/reports/report-service";
import { previewHistoricalReport } from "../../src/application/reports/historical-report-service";
import { PostgresCaseStore } from "./postgres-case-store";

const versionSchema = z
  .object({ expectedVersion: z.number().int().positive() })
  .strict();
const uuidSchema = z.string().uuid();

export interface CaseRequest {
  client: PoolClient;
  actor: CaseActor;
  method: string;
  pathname: string;
  searchParams: URLSearchParams;
  body?: unknown;
  requirePermission: (
    permission: "read" | "write" | "delete",
  ) => void | Promise<void>;
}

function invalid(message: string, status = 400): never {
  throw Object.assign(new Error(message), { status });
}

/** Session validation, grant fencing and transaction lifetime belong to the caller. */
export async function routeCaseRequest(request: CaseRequest): Promise<unknown> {
  const { method, pathname, searchParams, body, requirePermission } = request;
  const path = pathname.replace(/\/$/, "");
  const match = path.match(/^\/api\/cases(?:\/([^/]+)(.*))?$/);
  if (!match) invalid("找不到案件 API", 404);
  const context: CaseContext = {
    actor: request.actor,
    store: new PostgresCaseStore(request.client),
  };
  try {
    if (!match[1]) {
      if (method === "GET") {
        await requirePermission("read");
        if (searchParams.get("view") === "summary-v1") {
          // Shared App scope. Do not decode embedded calculation/report JSON.
          return (
            await request.client.query(`
            SELECT case_group_id,case_no,revision_no,version,
              document->>'customer' AS customer, document->>'location' AS location,
              document->>'title' AS title, document->>'taskCode' AS task_code,
              document->>'mode' AS mode, document->>'lifecycleStatus' AS lifecycle_status,
              document->>'calculationStatus' AS calculation_status, document->>'updatedAt' AS updated_at
            FROM grease_trap_core.cases c ORDER BY c.updated_at DESC, case_group_id`)
          ).rows;
        }
        return listCases(
          {
            search: searchParams.get("search") ?? "",
            mode: searchParams.get("mode") ?? "",
            status: searchParams.get("status") ?? "",
          },
          context,
        );
      }
      if (method === "POST") {
        await requirePermission("write");
        return createCase(createCaseSchema.strict().parse(body), context);
      }
      invalid("不支援的案件操作", 405);
    }
    const id = uuidSchema.parse(match[1]);
    const suffix = match[2] ?? "";
    if (method === "GET") {
      await requirePermission("read");
      if (!suffix) return getLatestCase(id, context);
      if (suffix === "/history") return listCaseHistory(id, context);
      if (suffix === "/reports/preview") return previewReport(id, context);
      const revision = suffix.match(/^\/revisions\/(\d+)(\/report)?$/);
      if (revision) {
        const revisionNo = z
          .number()
          .int()
          .min(1)
          .max(10000)
          .parse(Number(revision[1]));
        return revision[2]
          ? previewHistoricalReport(id, revisionNo, context)
          : getHistoricalCase(id, revisionNo, context);
      }
    } else if (method === "DELETE" && !suffix) {
      await requirePermission("delete");
      return deleteCaseGroup(
        id,
        versionSchema.parse(body).expectedVersion,
        context,
      );
    } else if (method === "POST") {
      await requirePermission("write");
      if (suffix === "/calculate") {
        if (
          !body ||
          typeof body !== "object" ||
          !("caseId" in body) ||
          body.caseId !== id
        )
          invalid("計算案件識別碼不一致");
        return calculateCase(body, context);
      }
      if (suffix === "/revisions")
        return createRevision(
          id,
          versionSchema.parse(body).expectedVersion,
          context,
        );
      if (suffix === "/reports/export")
        return exportReportDraft(
          id,
          versionSchema.parse(body).expectedVersion,
          context,
        );
    }
    invalid("找不到案件操作", 404);
  } catch (error) {
    if (error instanceof z.ZodError) invalid("案件資料格式不正確");
    throw error;
  }
}
