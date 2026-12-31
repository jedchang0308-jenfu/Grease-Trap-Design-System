import {
  calculateCurrentByArea,
  calculateCurrentByDiners,
  reverseCurrentByCapacity,
  type CurrentByAreaInput,
  type CurrentByDinersInput,
  type CurrentCapacityInput,
  type CurrentResult,
} from "@/domain/calculation/current";
import {
  calculateLegacyByArea,
  calculateLegacyByDiners,
  calculateLegacyFlowByEffectiveVolume,
  calculateLegacyMeasured,
  reverseLegacyByEffectiveVolume,
  type LegacyByAreaInput,
  type LegacyByDinersInput,
  type LegacyMeasuredInput,
  type LegacyResult,
  type LegacyReverseInput,
  type LegacyVolumeToFlowInput,
} from "@/domain/calculation/legacy";
import {
  calculationBasisDisplay,
  calculationTracksForMode,
} from "@/domain/rules/source-display";
import {
  DomainInputError,
  type Track,
  type Warning,
} from "@/domain/calculation/shared";

export const taskCodes = [
  "T01_DINERS_TO_FLOW",
  "T02_DINERS_TO_DESIGN",
  "T03_AREA_TO_FLOW",
  "T04_AREA_TO_DESIGN",
  "T05_DESIGN_TO_DINERS_AND_AREA",
  "T06_EFFECTIVE_VOLUME_TO_FLOW",
] as const;
export type TaskCode = (typeof taskCodes)[number];

export const calculationModes = [
  "LEGACY_QV",
  "CURRENT_QG",
  "DUAL_COMPARISON",
] as const;
export type CalculationMode = (typeof calculationModes)[number];
export type TrackStatus =
  | "CALCULATED"
  | "INSUFFICIENT_DATA"
  | "INVALID"
  | "ERROR";
export type CalculationStatus =
  | "COMPLETE"
  | "COMPLETE_WITH_REMINDER"
  | "BLOCKED";

export type CurrentCalculationInput =
  | ({ kind: "DINERS" } & CurrentByDinersInput)
  | ({ kind: "AREA" } & CurrentByAreaInput)
  | ({ kind: "REVERSE" } & CurrentCapacityInput);

export type LegacyCalculationInput =
  | ({ kind: "DINERS" } & LegacyByDinersInput)
  | ({ kind: "AREA" } & LegacyByAreaInput)
  | ({ kind: "MEASURED" } & LegacyMeasuredInput)
  | ({ kind: "REVERSE" } & LegacyReverseInput)
  | ({ kind: "VOLUME_TO_FLOW" } & LegacyVolumeToFlowInput);

export interface TrackAssessment {
  track: Track;
  status: TrackStatus;
  requiredFields: string[];
  missingFields: string[];
  errors: string[];
  ruleSetVersion: string;
  releaseRelevance: string;
}

export interface TrackExecution {
  assessment: TrackAssessment;
  result?: CurrentResult | LegacyResult;
}

export interface OrchestrationInput {
  taskCode: TaskCode;
  mode: CalculationMode;
  currentInputs?: CurrentCalculationInput;
  legacyInputs?: LegacyCalculationInput;
}

export interface OrchestrationResult {
  taskCode: TaskCode;
  mode: CalculationMode;
  methodCodes: string[];
  status: CalculationStatus;
  releaseEligible: boolean;
  trackAssessments: TrackAssessment[];
  results: Partial<Record<Track, CurrentResult | LegacyResult>>;
  warnings: Warning[];
}

export function deriveCaseStatus(
  mode: CalculationMode,
  statuses: TrackStatus[],
): CalculationStatus {
  let calculated = 0;
  for (const status of statuses) if (status === "CALCULATED") calculated++;
  return statusForCount(mode, calculated);
}

function statusForCount(
  mode: CalculationMode,
  calculated: number,
): CalculationStatus {
  if (calculated === 0) return "BLOCKED";
  if (mode === "DUAL_COMPARISON" && calculated === 1)
    return "COMPLETE_WITH_REMINDER";
  return "COMPLETE";
}

function calculateCurrent(input: CurrentCalculationInput) {
  return input.kind === "DINERS"
    ? calculateCurrentByDiners(input)
    : input.kind === "AREA"
      ? calculateCurrentByArea(input)
      : reverseCurrentByCapacity(input);
}

function calculateLegacy(input: LegacyCalculationInput) {
  switch (input.kind) {
    case "DINERS":
      return calculateLegacyByDiners(input);
    case "AREA":
      return calculateLegacyByArea(input);
    case "MEASURED":
      return calculateLegacyMeasured(input);
    case "REVERSE":
      return reverseLegacyByEffectiveVolume(input);
    default:
      return calculateLegacyFlowByEffectiveVolume(input);
  }
}

function assess(
  track: Track,
  input: OrchestrationInput,
  results: OrchestrationResult["results"],
): TrackAssessment {
  const current = track === "CURRENT_QG";
  const key = current ? "currentInputs" : "legacyInputs";
  const ruleSetVersion = current ? "2020.1" : "legacy.1";
  const label = calculationBasisDisplay[track].shortLabel;
  if (!input[key])
    return {
      track,
      status: "INSUFFICIENT_DATA",
      requiredFields: [key],
      missingFields: [key],
      errors: [],
      ruleSetVersion,
      releaseRelevance: `${label}尚未完成計算；另一種算法依據有效時，仍可產生報告草稿。`,
    };
  try {
    results[track] = current
      ? calculateCurrent(input.currentInputs!)
      : calculateLegacy(input.legacyInputs!);
    return {
      track,
      status: "CALCULATED",
      requiredFields: [],
      missingFields: [],
      errors: [],
      ruleSetVersion,
      releaseRelevance: `${label}已完成。`,
    };
  } catch (error) {
    if (error instanceof DomainInputError) {
      const insufficient =
        !current &&
        error.fields.some((field) => field.includes("selectionReason"));
      return {
        track,
        status: insufficient ? "INSUFFICIENT_DATA" : "INVALID",
        requiredFields: current ? [] : error.fields,
        missingFields: insufficient ? error.fields : [],
        errors: [error.message],
        ruleSetVersion,
        releaseRelevance:
          label + (current ? "輸入不成立。" : "資料不足或輸入不成立。"),
      };
    }
    return {
      track,
      status: "ERROR",
      requiredFields: [],
      missingFields: [],
      errors: [`${label}計算未完成。`],
      ruleSetVersion,
      releaseRelevance: `${label}執行錯誤。`,
    };
  }
}

export function orchestrateCalculation(
  input: OrchestrationInput,
): OrchestrationResult {
  const trackAssessments: TrackAssessment[] = [];
  const warnings: Warning[] = [];
  const results: Partial<Record<Track, CurrentResult | LegacyResult>> = {};
  const methodCodes: string[] = [];
  for (const track of calculationTracksForMode(input.mode)) {
    trackAssessments.push(assess(track, input, results));
    const result = results[track];
    if (result) {
      methodCodes.push(result.methodCode);
      warnings.push(...result.warnings);
    }
  }
  const status = statusForCount(input.mode, methodCodes.length);
  return {
    taskCode: input.taskCode,
    mode: input.mode,
    methodCodes,
    status,
    releaseEligible: status !== "BLOCKED",
    trackAssessments,
    results,
    warnings,
  };
}
