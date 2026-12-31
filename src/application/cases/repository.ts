import { AppProblem } from "@/application/problem";
import { resolveCaseContext, type CaseContext } from "./service-context";
import { platformRequest } from "@/infrastructure/data/platform-api";
import {
  type CaseMutator,
  type CaseRecord,
} from "@/infrastructure/data/case-store";
import { REPORT_NUMBER_PLACEHOLDER } from "@/domain/report/types";

let caseDateFormat: Intl.DateTimeFormat;
function caseNumberDate(date = new Date()) {
  caseDateFormat ??= new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  });

  const parts = caseDateFormat.formatToParts(date);
  const values = Object.fromEntries(
    parts
      .filter(({ type }) => type !== "literal")
      .map(({ type, value }) => [type, value]),
  );
  return `${values.year}${values.month}${values.day}`;
}

const activeCaseLifecycles = new Set([
  "DRAFT",
  "INPUT_READY",
  "CALCULATED",
  "REPORT_DRAFT",
]);

function caseNumberSequence(caseNo: string, date: string) {
  const match = caseNo.match(/^GTC-(\d+)-(\d{2})$/);
  if (!match || match[1] !== date) return null;
  const sequence = Number(match[2]);
  return sequence >= 1 && sequence <= 99 ? sequence : null;
}

function firstAvailableSequence(usedSequences: Set<number>) {
  for (let sequence = 1; sequence <= 99; sequence++) {
    if (!usedSequences.has(sequence)) return sequence;
  }
}

async function migrateExistingCaseNumbers() {
  const { store: caseStore } = await resolveCaseContext();
  const records = await caseStore.list();
  const recordsByDate = new Map<string, CaseRecord[]>();

  for (const record of records) {
    const date = caseNumberDate(new Date(record.created_at));
    const dateRecords = recordsByDate.get(date) ?? [];
    dateRecords.push(record);
    recordsByDate.set(date, dateRecords);
  }

  const migrationPlans = new Map<string, string>();
  for (const [date, dateRecords] of recordsByDate) {
    const orderedRecords = [...dateRecords].sort(
      (left, right) =>
        left.created_at.localeCompare(right.created_at) ||
        left.id.localeCompare(right.id),
    );
    const usedSequences = new Set<number>();

    for (const record of orderedRecords) {
      const sequence = caseNumberSequence(record.case_no, date);
      if (sequence !== null && !usedSequences.has(sequence)) {
        usedSequences.add(sequence);
        migrationPlans.set(record.case_group_id, record.case_no);
      }
    }

    for (const record of orderedRecords) {
      if (
        migrationPlans.has(record.case_group_id) ||
        !activeCaseLifecycles.has(record.lifecycle_status)
      ) {
        continue;
      }
      const sequence = firstAvailableSequence(usedSequences);
      if (sequence === undefined) {
        throw new AppProblem({
          code: "CASE_NUMBER_EXHAUSTED",
          title: "今日案件編號已用完",
          userMessage: "今日案件編號已達 99 筆，請隔日再建立案件。",
          retryable: false,
        });
      }
      usedSequences.add(sequence);
      migrationPlans.set(
        record.case_group_id,
        `GTC-${date}-${String(sequence).padStart(2, "0")}`,
      );
    }
  }

  for (const record of records) {
    const nextCaseNumber = migrationPlans.get(record.case_group_id);
    if (
      nextCaseNumber === undefined ||
      nextCaseNumber === record.case_no ||
      !activeCaseLifecycles.has(record.lifecycle_status)
    ) {
      continue;
    }

    await caseStore.mutate(record.case_group_id, (current) => ({
      next: {
        ...current,
        case_no: nextCaseNumber,
        version: current.version + 1,
        updated_at: new Date().toISOString(),
      },
      result: undefined,
    }));
  }
}

let caseNumberMigrationPromise: Promise<void> | null = null;

function ensureCaseNumberMigration() {
  caseNumberMigrationPromise ??= migrateExistingCaseNumbers().finally(() => {
    caseNumberMigrationPromise = null;
  });
  return caseNumberMigrationPromise;
}

async function makeCaseNumber() {
  const { store: caseStore } = await resolveCaseContext();
  const date = caseNumberDate();
  const prefix = `GTC-${date}-`;
  const usedSequences = new Set<number>();
  for (const record of await caseStore.list()) {
    const used = caseNumberSequence(record.case_no, date);
    if (used !== null) usedSequences.add(used);
  }
  const sequence = firstAvailableSequence(usedSequences);
  if (sequence === undefined) {
    throw new AppProblem({
      code: "CASE_NUMBER_EXHAUSTED",
      title: "今日案件編號已用完",
      userMessage: "今日案件編號已達 99 筆，請隔日再建立案件。",
      retryable: false,
    });
  }
  return `${prefix}${String(sequence).padStart(2, "0")}`;
}

export async function createCase(
  input: {
    customer: string;
    location: string;
    title: string;
    purpose: string;
    taskCode: string;
    mode: string;
  },
  context?: CaseContext,
) {
  if (!context && import.meta.env.VITE_APP_MODE === "platform")
    return platformRequest<CaseRecord>("/api/cases", {
      method: "POST",
      body: input,
    });
  const { actor, store: caseStore } = await resolveCaseContext(context);
  if (!context) await ensureCaseNumberMigration();
  const now = new Date().toISOString();
  const caseGroupId = crypto.randomUUID();
  const record: CaseRecord = {
    id: crypto.randomUUID(),
    case_group_id: caseGroupId,
    case_no: context ? "SERVER_ASSIGNED" : await makeCaseNumber(),
    revision_no: 1,
    customer: input.customer,
    location: input.location,
    title: input.title,
    purpose: input.purpose,
    dining_type: null,
    task_code: input.taskCode,
    mode: input.mode,
    lifecycle_status: "DRAFT",
    calculation_status: null,
    input_payload: {},
    version: 1,
    created_by: actor.id,
    created_by_name: actor.displayName,
    prepared_by: null,
    prepared_by_name: null,
    created_at: now,
    updated_at: now,
    calculations: [],
    assessments: [],
    overrides: [],
    report_draft: null,
  };
  return caseStore.create(record);
}

type CaseFilters = {
  search: string;
  mode: string;
  status: string;
};

export function filterCases<
  T extends Pick<
    CaseRecord,
    | "customer"
    | "case_no"
    | "title"
    | "mode"
    | "lifecycle_status"
    | "calculation_status"
  >,
>(items: T[], { search, mode, status }: CaseFilters) {
  const term = search.toLocaleLowerCase("zh-Hant");
  const numeric = /^\d+$/.test(term);
  const matches = (value: string) => {
    if (numeric) return value.includes(term);
    const text = /^[ -~\u3400-\u9fff]*$/.test(value)
      ? value.toLowerCase()
      : value.toLocaleLowerCase("zh-Hant");
    return text.includes(term);
  };
  return items.filter(
    (item) =>
      (!mode || item.mode === mode) &&
      (!status ||
        item.lifecycle_status === status ||
        item.calculation_status === status) &&
      (!term ||
        matches(item.customer) ||
        matches(item.case_no) ||
        matches(item.title)),
  );
}

export async function listCases(filters: CaseFilters, context?: CaseContext) {
  if (!context && import.meta.env.VITE_APP_MODE === "platform")
    return platformRequest<CaseRecord[]>(
      `/api/cases?${new URLSearchParams(filters)}`,
    );
  const { store: caseStore } = await resolveCaseContext(context);
  if (!context) await ensureCaseNumberMigration();
  return filterCases(await caseStore.list(), filters);
}

export async function getLatestCase(
  caseGroupId: string,
  context?: CaseContext,
) {
  if (!context && import.meta.env.VITE_APP_MODE === "platform")
    return platformRequest<CaseRecord>(`/api/cases/${caseGroupId}`);
  const { store: caseStore } = await resolveCaseContext(context);
  if (!context) await ensureCaseNumberMigration();
  return caseStore.get(caseGroupId);
}

export async function mutateCase<T>(
  caseGroupId: string,
  mutator: CaseMutator<T>,
  context?: CaseContext,
) {
  const { store: caseStore } = await resolveCaseContext(context);
  return caseStore.mutate(caseGroupId, mutator);
}

export async function deleteCaseGroup(
  caseGroupId: string,
  expectedVersion?: number,
  context?: CaseContext,
) {
  if (!context && import.meta.env.VITE_APP_MODE === "platform")
    return platformRequest<{ caseId: string }>(`/api/cases/${caseGroupId}`, {
      method: "DELETE",
      body: { expectedVersion },
    });
  const { store: caseStore } = await resolveCaseContext(context);
  const current = await caseStore.get(caseGroupId);
  await caseStore.beginDelete(caseGroupId, expectedVersion ?? current.version);
  while ((await caseStore.purgeRevisions(caseGroupId)) > 0) {
    // Keep each batch small so an interrupted browser can safely resume.
  }
  await caseStore.finishDelete(caseGroupId);
  return { caseId: caseGroupId };
}

export function presentCase(record: CaseRecord) {
  const reports = record.report_draft
    ? [
        {
          id: record.report_draft.id,
          status: record.report_draft.status,
          reportNumber: REPORT_NUMBER_PLACEHOLDER,
        },
      ]
    : [];
  return Object.assign(structuredClone(record), {
    caseId: record.case_group_id,
    reports,
  });
}
