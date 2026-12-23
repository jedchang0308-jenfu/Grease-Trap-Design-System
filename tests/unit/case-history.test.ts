import { describe, expect, it } from "vitest";
import { calculateMissingRevisionNos } from "@/application/cases/history-service";
import { historicalReportFileName } from "@/application/reports/historical-report-service";
import type { CaseRecord } from "@/infrastructure/data/case-store";
import { createCaseSchema } from "@/application/cases/schemas";

// case-history
function record(revisionNo: number): CaseRecord {
  return { revision_no: revisionNo } as CaseRecord;
}

describe("case history presentation helpers", () => {
  it("identifies gaps between the current revision and archived revisions", () => {
    expect(
      calculateMissingRevisionNos(record(5), [record(4), record(2)]),
    ).toEqual([1, 3]);
    expect(calculateMissingRevisionNos(record(1), [])).toEqual([]);
  });

  it("makes historical PDF provenance visible in the filename", () => {
    expect(historicalReportFileName("GTC-260921-02", 1)).toBe(
      "GTC-260921-02-R01-REGENERATED.pdf",
    );
    expect(historicalReportFileName("GTC-260921-02", 12)).toBe(
      "GTC-260921-02-R12-REGENERATED.pdf",
    );
  });
});

// case-schemas
describe("createCaseSchema", () => {
  it("accepts a case with no optional basic metadata", () => {
    const result = createCaseSchema.parse({
      taskCode: "T02_DINERS_TO_DESIGN",
      mode: "CURRENT_QG",
    });

    expect(result).toMatchObject({
      customer: "",
      location: "",
      title: "",
      purpose: "",
    });
  });

  it("accepts blank values submitted by the browser form", () => {
    const result = createCaseSchema.safeParse({
      customer: "",
      location: "",
      title: "",
      purpose: "",
      evidenceSource: "",
      taskCode: "T04_AREA_TO_DESIGN",
      mode: "DUAL_COMPARISON",
    });

    expect(result.success).toBe(true);
  });

  it("limits effective-volume-to-flow cases to algorithm A", () => {
    expect(
      createCaseSchema.safeParse({
        taskCode: "T06_EFFECTIVE_VOLUME_TO_FLOW",
        mode: "LEGACY_QV",
      }).success,
    ).toBe(true);
    expect(
      createCaseSchema.safeParse({
        taskCode: "T06_EFFECTIVE_VOLUME_TO_FLOW",
        mode: "CURRENT_QG",
      }).success,
    ).toBe(false);
  });
});
