import { describe, expect, it } from "vitest";
import {
  buildDesignResults,
  buildInputGroups,
  buildInputCompletenessBadges,
  formulaValues,
} from "@/domain/report/presentation";
import type { SnapshotRun } from "@/domain/report/types";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { DesignResultsTable } from "@/ui/components/design-results-table";

// report-presentation
function run(track: "CURRENT_QG" | "LEGACY_QV"): SnapshotRun {
  return {
    id: track,
    track,
    methodCode: "TEST",
    semantics: "TEST",
    inputHash: "a".repeat(64),
    raw: {},
    adopted:
      track === "CURRENT_QG"
        ? { qLpm: "60", gKg: "8" }
        : { qLph: "900", effectiveVolumeL: "150" },
    ruleSet: {
      code: "TEST",
      version: "1",
      checksum: "b".repeat(64),
      sourceCode: "TEST",
      sourceTitle: "TEST",
      sourceHash: "c".repeat(64),
    },
    steps: [],
    warnings: [],
  };
}

describe("report presentation model", () => {
  it("shows only completed-track inputs and classifies their roles", () => {
    const groups = buildInputGroups(
      {
        currentInputs: {
          kind: "DINERS",
          diningType: "CHINESE",
          people: "100",
          greaseCleaningDays: "7",
          sedimentCleaningDays: "7",
          unused: "do-not-show",
        },
        legacyInputs: {
          kind: "DINERS",
          people: "80",
          qLitersPerPersonMeal: "30",
          operationHours: "4",
          safetyFactor: "1.5",
        },
      },
      ["CURRENT_QG"],
    );

    expect(groups).toHaveLength(1);
    expect(groups[0].track).toBe("CURRENT_QG");
    expect(groups[0].rows).toContainEqual(
      expect.objectContaining({
        label: "每日用餐人數",
        value: "100",
        unit: "人/日",
        role: "案件資料",
      }),
    );
    expect(groups[0].rows.map((row) => row.value)).not.toContain("do-not-show");
  });

  it("summarizes condition completeness and structured engineering reasons", () => {
    const inputs = {
      currentInputs: {
        kind: "DINERS",
        diningType: "CHINESE",
        people: "100",
        actualUseMinutes: "480",
        greaseCleaningDays: "7",
        sedimentCleaningDays: "7",
      },
      legacyInputs: {
        kind: "DINERS",
        people: "80",
        qLitersPerPersonMeal: "30",
        operationHours: "4",
        safetyFactor: "1.5",
        selectionSourceType: "來源表範圍選值",
        selectionBasis: "依餐飲型態選用",
      },
    };

    const groups = buildInputGroups(inputs, ["CURRENT_QG", "LEGACY_QV"]);
    const badges = buildInputCompletenessBadges(
      inputs,
      ["CURRENT_QG", "LEGACY_QV"],
      "DUAL_COMPARISON",
    );

    expect(
      groups[1].rows.find((row) => row.label === "每日廚房使用時間 t"),
    ).toMatchObject({
      role: "本案調整值",
      sourceNote:
        "取代給排水設計技術規範附錄第 5 點 流量 Q 公式中的 t（每日廚房使用時間）；需保留案件依據。",
    });
    expect(
      groups[0].rows.find((row) => row.label === "取值依據"),
    ).toMatchObject({
      value: "依餐飲型態選用",
      role: "工程選值",
    });
    expect(badges.map((badge) => badge.label)).toEqual([
      "已完成計算（含本案調整或實測條件）",
      "工程選值已記錄",
    ]);
    expect(groups.map((group) => group.track)).toEqual([
      "LEGACY_QV",
      "CURRENT_QG",
    ]);
  });

  it("keeps comparable flow units separate from non-applicable outputs", () => {
    const model = buildDesignResults(
      [run("CURRENT_QG"), run("LEGACY_QV")],
      "DUAL_COMPARISON",
    );
    const rows = model.rows;
    const normalizedFlow = rows.find((row) => row.label === "計算流量 Q");
    const grease = rows.find((row) => row.label === "截留油脂及沉積殘留物量 G");
    const volume = rows.find((row) => row.label === "所需除油室有效容積 V");

    expect(normalizedFlow?.cells.CURRENT_QG).toMatchObject({
      state: "VALUE",
      value: "60",
      unit: "L/min",
    });
    expect(normalizedFlow?.cells.LEGACY_QV).toMatchObject({
      state: "VALUE",
      value: "15",
      unit: "L/min",
    });
    expect(grease?.cells.LEGACY_QV.state).toBe("NOT_APPLICABLE");
    expect(volume?.cells.CURRENT_QG.state).toBe("NOT_APPLICABLE");
    expect(rows.some((row) => row.label === "原始計算流量 Q")).toBe(false);
    expect(model.tracks).toEqual(["LEGACY_QV", "CURRENT_QG"]);
  });

  it("labels every value in a known formula substitution", () => {
    const values = formulaValues({
      sequence: 1,
      formulaCode: "LEG-DIN-Q",
      expression: "Qhour=(n×q/t)×k",
      substitution: "100×30÷5×1.5",
      result: "900",
      unit: "L/h",
      sourceRef: "TEST",
    });

    expect(values).toEqual([
      expect.objectContaining({ symbol: "n", label: "每餐用餐人數" }),
      expect.objectContaining({ symbol: "q", unit: "L/(人·餐)" }),
      expect.objectContaining({ symbol: "t", unit: "h" }),
      expect.objectContaining({ symbol: "k", role: "算法依據參數" }),
    ]);
  });

  it.each([
    [
      "CUR-DIN-Q",
      ["N", "Wm'", "t", "k"],
      ["人/日", "L/人", "min/日", "無單位"],
    ],
    [
      "CUR-REV-N-Q",
      ["Qcapacity", "t", "Wm'", "k"],
      ["L/min", "min/日", "L/人", "無單位"],
    ],
    ["CUR-DIN-GU", ["N", "gu", "iu", "1000"], ["人/日", "g/人", "日", ""]],
    [
      "CUR-AREA-GU",
      ["A", "gu", "n", "n0", "iu", "1000"],
      ["m²", "g/(m²·日)", "人/(餐位·日)", "人/(餐位·日)", "日", ""],
    ],
    ["LEG-PERIOD-2", ["n", "q", "t"], ["人/餐", "L/(人·餐)", "h"]],
    [
      "LEG-REV-N",
      ["6", "Veff", "t", "q", "k"],
      ["", "L", "h", "L/(人·餐)", "無單位"],
    ],
    ["LEG-VOL-QH", ["6", "Veff"], ["1/h", "L"]],
  ] as const)(
    "preserves substitution order and units for %s",
    (formulaCode, order, units) => {
      const inputs = order.map((_, i) => String(i + 1));
      const values = formulaValues({
        sequence: 1,
        formulaCode,
        expression: "",
        substitution: inputs.join(" × "),
        result: "",
        unit: "",
        sourceRef: "TEST",
      });

      expect(values.map((entry) => entry.symbol)).toEqual(order);
      expect(values.map((entry) => entry.value)).toEqual(inputs);
      expect(values.map((entry) => entry.unit)).toEqual(units);
    },
  );

  it("presents effective-volume-to-flow inputs without treating volume as an output", () => {
    const groups = buildInputGroups(
      {
        legacyInputs: {
          kind: "VOLUME_TO_FLOW",
          effectiveVolumeL: "500",
          evidenceSource: "設備圖面 A-01",
        },
      },
      ["LEGACY_QV"],
    );
    const model = buildDesignResults(
      [
        {
          track: "LEGACY_QV",
          methodCode: "LEGACY_FLOW_BY_EFFECTIVE_VOLUME",
          adopted: { qLph: "3000" },
        },
      ],
      "LEGACY_QV",
    );

    expect(groups[0].rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: "設備除油室有效容積 V",
          value: "500",
        }),
        expect.objectContaining({
          label: "有效容積資料來源／證據",
          value: "設備圖面 A-01",
        }),
      ]),
    );
    expect(model.rows).toHaveLength(1);
    expect(model.rows[0]).toMatchObject({
      label: "計算流量 Q",
      cells: { LEGACY_QV: { state: "VALUE", value: "50", unit: "L/min" } },
    });
  });
});

const reportFontRoot = path.resolve("public", "report-fonts");

describe("report font assets", () => {
  it("prepares the bundled Traditional Chinese variable font and its license", async () => {
    const [css, license, files] = await Promise.all([
      readFile(path.join(reportFontRoot, "report-font.css"), "utf8"),
      readFile(path.join(reportFontRoot, "LICENSE.txt"), "utf8"),
      readdir(path.join(reportFontRoot, "files")),
    ]);

    expect(css).toContain("font-family: 'Jenfu Report Sans'");
    expect(css).toContain("font-display: block");
    expect(css).toContain("unicode-range:");
    expect(css).not.toContain("font-display: swap");
    expect(
      files.filter((file) => file.endsWith(".woff2")).length,
    ).toBeGreaterThan(100);
    expect(license).toContain("SIL OPEN FONT LICENSE Version 1.1");
  });
});

// design-results-table
describe("DesignResultsTable", () => {
  it("uses the report result model and unified comparison units", () => {
    const html = renderToStaticMarkup(
      <DesignResultsTable
        mode="DUAL_COMPARISON"
        runs={[
          {
            track: "CURRENT_QG",
            adopted: { qLpm: "21.9", gKg: "2.8" },
          },
          {
            track: "LEGACY_QV",
            adopted: { qLph: "900", effectiveVolumeL: "150" },
          },
        ]}
      />,
    );

    expect(html).toContain('aria-label="本次設計結果"');
    expect(html).toContain("計算流量 Q");
    expect(html).toContain('15</strong><span class="design-result-unit">L/min');
    expect(html).toContain("此算法未直接計算");
    expect(html).not.toContain("900</strong>");
  });
});
