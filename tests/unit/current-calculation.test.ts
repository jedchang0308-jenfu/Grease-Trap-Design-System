import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import {
  calculateCurrentByArea,
  calculateCurrentByDiners,
  resolveN0,
  reverseCurrentByCapacity,
} from "@/domain/calculation/current";
import {
  calculateLegacyByArea,
  calculateLegacyByDiners,
  calculateLegacyFlowByEffectiveVolume,
  calculateLegacyMeasured,
  reverseLegacyByEffectiveVolume,
} from "@/domain/calculation/legacy";
import { presentRuleSets } from "@/domain/rules/catalog";
import {
  calculationTrackOrder,
  calculationTracksForMode,
} from "@/domain/rules/source-display";
import {
  deriveCaseStatus,
  orchestrateCalculation,
  type TrackStatus,
} from "@/domain/calculation/orchestration";

// current-calculation
describe("current Q/G official regression", () => {
  it("recalculates CUR-DIN-001 with raw and adopted values", () => {
    const result = calculateCurrentByDiners({
      diningType: "CHINESE",
      people: "1000",
      greaseCleaningDays: "7",
      sedimentCleaningDays: "7",
    });
    expect(
      new Decimal(result.raw.qLpm!)
        .minus("388.8888888888888888888888888888888888889")
        .abs()
        .lt("1e-32"),
    ).toBe(true);
    expect(result.raw.gKg).toBe("112");
    expect(result.adopted.qLpm).toBe("388.9");
    expect(result.adopted.gKg).toBe("112");
    expect(
      result.steps
        .filter((step) => step.formulaCode.startsWith("CUR-DIN-G"))
        .every((step) => step.unit === "kg"),
    ).toBe(true);
  });

  it("recalculates CUR-SCHOOL-001", () => {
    const result = calculateCurrentByDiners({
      diningType: "SCHOOL_LUNCH",
      people: "2150",
      greaseCleaningDays: "7",
      sedimentCleaningDays: "7",
    });
    expect(result.raw.qLpm).toBe("235.15625");
    expect(result.raw.gKg).toBe("15.05");
    expect(result.adopted.qLpm).toBe("235.2");
    expect(result.adopted.gKg).toBe("15.1");
  });

  it("uses only the exact 610 m2 source exception", () => {
    const result = calculateCurrentByArea({
      diningType: "CHINESE",
      kitchenArea: "210",
      diningArea: "400",
      greaseCleaningDays: "7",
      sedimentCleaningDays: "7",
    });
    expect(result.raw.qLpm).toMatch(/^566\.891339869281/);
    expect(result.raw.gKg).toMatch(/^163\.264705882352/);
    expect(result.adopted.qLpm).toBe("566.9");
    expect(result.adopted.gKg).toBe("163.3");
    expect(result.warnings.map((warning) => warning.code)).toContain(
      "SOURCE_EXCEPTION",
    );
    expect(() => resolveN0("CHINESE", "609.9")).toThrow(/空白|來源範圍/);
    expect(() => resolveN0("CHINESE", "610.1")).toThrow(/空白|來源範圍/);
    const maximum = (qCapacityLpm: number) =>
      reverseCurrentByCapacity({
        diningType: "CHINESE",
        qCapacityLpm,
        gCapacityKg: 164,
        greaseCleaningDays: 7,
        sedimentCleaningDays: 7,
        evidenceSource: "QA fixture",
      }).adopted.areaEquivalentMaxM2;
    expect(maximum(567)).toBe("610");
    expect(maximum(566)).toBe("400");
  });

  it("interpolates only between adjacent numeric points", () => {
    expect(resolveN0("WESTERN", "112.5").value.toString()).toBe("2.05");
    expect(() => resolveN0("WESTERN", "90")).toThrow(/空白|破折號/);
    expect(() => resolveN0("JAPANESE", "450")).toThrow(/空白|破折號/);
  });

  it("keeps reverse capacity comparisons strict", () => {
    const forward = calculateCurrentByDiners({
      diningType: "CHINESE",
      people: "100",
      greaseCleaningDays: "7",
      sedimentCleaningDays: "7",
    });
    const reverse = reverseCurrentByCapacity({
      diningType: "CHINESE",
      qCapacityLpm: forward.raw.qLpm!,
      gCapacityKg: forward.raw.gKg!,
      evidenceSource: "QA fixture",
      greaseCleaningDays: "7",
      sedimentCleaningDays: "7",
    });
    expect(reverse.adopted.dinersEquivalentMax).toBe("99");
  });
});

describe("legacy Q/V source regression", () => {
  it("recalculates LEG-MEAL-001 instead of copying 178.1", () => {
    const result = calculateLegacyByDiners({
      aggregation: "SOURCE_ARITHMETIC_MEAN",
      qLitersPerPersonMeal: "50",
      operationHours: "4",
      safetyFactor: "1.5",
      periods: [
        {
          label: "午餐",
          people: "50",
          qLitersPerPersonMeal: "50",
          operationHours: "4",
        },
        {
          label: "晚餐",
          people: "80",
          qLitersPerPersonMeal: "50",
          operationHours: "5",
        },
      ],
    });
    expect(result.raw.qLph).toBe("1068.75");
    expect(result.raw.effectiveVolumeL).toBe("178.125");
    expect(result.adopted.effectiveVolumeL).toBe("178.2");
  });

  it("recalculates the school example with the omitted zero restored", () => {
    const result = calculateLegacyByDiners({
      people: "1500",
      qLitersPerPersonMeal: "100",
      operationHours: "10",
      safetyFactor: "1.3",
    });
    expect(result.raw.qLph).toBe("19500");
    expect(result.raw.effectiveVolumeL).toBe("3250");
  });

  it("calculates measured and area source examples", () => {
    const measured = calculateLegacyMeasured({
      measuredWastewaterL: "2000",
      operationHours: "4",
      safetyFactor: "1.2",
    });
    expect(measured.raw.qLph).toBe("600");
    expect(measured.raw.effectiveVolumeL).toBe("100");

    const area = calculateLegacyByArea({
      areaM2: "200",
      dinerDensity: "0.5",
      turnover: "8",
      qLitersPerPersonMeal: "30",
      operationHours: "12",
      safetyFactor: "1.5",
    });
    expect(area.raw.qLph).toBe("3000");
    expect(area.raw.effectiveVolumeL).toBe("500");
  });

  it.each([
    ["B", "1.3", "780", "130"],
    ["B", "1.4", "840", "140"],
    ["C", "1.2", "720", "120"],
    ["C", "1.3", "780", "130"],
  ] as const)(
    "accepts the explicit %s factor %s with an optional reason",
    (safetyClass, safetyFactor, qLph, effectiveVolumeL) => {
      const input = {
        people: "100",
        qLitersPerPersonMeal: "30",
        operationHours: "5",
        safetyFactor,
        safetyClass,
      };
      const result = calculateLegacyByDiners(input);

      expect(result.raw).toEqual({ qLph, effectiveVolumeL });
      expect(result.adopted).toEqual({ qLph, effectiveVolumeL });
      expect(
        calculateLegacyByDiners({
          ...input,
          selectionReason: "依本案餐飲條件選定來源允許值。",
        }),
      ).toEqual(result);
    },
  );

  it.each([
    ["A", "1.3"],
    ["B", "1.2"],
    ["B", "1.35"],
    ["C", "1.4"],
    ["C", "1.25"],
    ["B", ""],
    ["C", ""],
  ] as const)(
    "rejects a missing or non-source %s factor %s even with a reason",
    (safetyClass, safetyFactor) => {
      expect(() =>
        calculateLegacyByDiners({
          people: "100",
          qLitersPerPersonMeal: "30",
          operationHours: "5",
          safetyFactor,
          safetyClass,
          selectionReason: "已填理由仍不得使用來源未允許的係數。",
        }),
      ).toThrow(/safetyFactor|安全係數/);
    },
  );

  it("rounds reverse results down", () => {
    const result = reverseLegacyByEffectiveVolume({
      effectiveVolumeL: "500",
      qLitersPerPersonMeal: "30",
      operationHours: "12",
      safetyFactor: "1.5",
      dinerDensity: "0.5",
      turnover: "8",
    });
    expect(result.adopted.dinersEquivalentMax).toBe("800");
    expect(result.adopted.areaEquivalentMaxM2).toBe("200");
  });

  it("converts effective volume into design flow with the source coefficient", () => {
    const result = calculateLegacyFlowByEffectiveVolume({
      effectiveVolumeL: "500",
      evidenceSource: "設備圖面 A-01",
    });

    expect(result.methodCode).toBe("LEGACY_FLOW_BY_EFFECTIVE_VOLUME");
    expect(result.raw.qLph).toBe("3000");
    expect(result.raw.qLpm).toBe("50");
    expect(result.steps.map((item) => item.formulaCode)).toEqual([
      "LEG-VOL-QH",
      "LEG-VOL-QM",
    ]);
  });
});

// calculation-track-order
describe("calculation track display order", () => {
  it("uses algorithm A before algorithm B for dual-track displays", () => {
    expect(calculationTrackOrder).toEqual(["LEGACY_QV", "CURRENT_QG"]);
    expect(calculationTracksForMode("DUAL_COMPARISON")).toEqual([
      "LEGACY_QV",
      "CURRENT_QG",
    ]);
    expect(presentRuleSets().map((rule) => rule.methodFamily)).toEqual([
      "LEGACY_QV",
      "CURRENT_QG",
    ]);
  });
});

// orchestration
describe("dual track release matrix", () => {
  const matrix: Array<[TrackStatus, TrackStatus, string, boolean]> = [
    ["CALCULATED", "CALCULATED", "COMPLETE", true],
    ["CALCULATED", "INSUFFICIENT_DATA", "COMPLETE_WITH_REMINDER", true],
    ["INSUFFICIENT_DATA", "CALCULATED", "COMPLETE_WITH_REMINDER", true],
    ["CALCULATED", "ERROR", "COMPLETE_WITH_REMINDER", true],
    ["INVALID", "CALCULATED", "COMPLETE_WITH_REMINDER", true],
    ["INSUFFICIENT_DATA", "INVALID", "BLOCKED", false],
    ["ERROR", "ERROR", "BLOCKED", false],
  ];

  it.each(matrix)(
    "derives %s + %s as %s",
    (current, legacy, status, releaseEligible) => {
      const actual = deriveCaseStatus("DUAL_COMPARISON", [current, legacy]);
      expect(actual).toBe(status);
      expect(actual !== "BLOCKED").toBe(releaseEligible);
    },
  );

  it("does not create a fake result for a missing track", () => {
    const result = orchestrateCalculation({
      taskCode: "T02_DINERS_TO_DESIGN",
      mode: "DUAL_COMPARISON",
      currentInputs: {
        kind: "DINERS",
        diningType: "CHINESE",
        people: "1000",
        greaseCleaningDays: "7",
        sedimentCleaningDays: "7",
      },
    });
    expect(result.status).toBe("COMPLETE_WITH_REMINDER");
    expect(result.releaseEligible).toBe(true);
    expect(result.results.CURRENT_QG).toBeDefined();
    expect(result.results.LEGACY_QV).toBeUndefined();
    expect(
      result.trackAssessments.find((item) => item.track === "LEGACY_QV")
        ?.status,
    ).toBe("INSUFFICIENT_DATA");
  });

  it("runs the effective-volume-to-flow task on the legacy track", () => {
    const result = orchestrateCalculation({
      taskCode: "T06_EFFECTIVE_VOLUME_TO_FLOW",
      mode: "LEGACY_QV",
      legacyInputs: {
        kind: "VOLUME_TO_FLOW",
        effectiveVolumeL: "500",
        evidenceSource: "設備圖面 A-01",
      },
    });

    expect(result.status).toBe("COMPLETE");
    expect(result.results.LEGACY_QV?.adopted.qLph).toBe("3000");
  });
});
