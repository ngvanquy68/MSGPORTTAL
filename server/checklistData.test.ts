import { describe, expect, it } from "vitest";
import { cycleInfo, safeExcelText } from "./checklistData";

describe("Checklist cycle and export helpers", () => {
  it("calculates Monday-based weeks in Asia/Ho_Chi_Minh", () => {
    const sundayInVietnam = new Date("2026-12-27T16:30:00.000Z");
    expect(cycleInfo("week", sundayInVietnam).key).toBe("2026-12-21");
  });

  it("calculates day, month and quarter cycles", () => {
    const date = new Date("2026-12-24T01:00:00.000Z");
    expect(cycleInfo("day", date).key).toBe("2026-12-24");
    expect(cycleInfo("month", date).key).toBe("2026-12");
    expect(cycleInfo("quarter", date).key).toBe("2026-Q4");
  });

  it("prefixes spreadsheet formula characters to block formula injection", () => {
    expect(safeExcelText("=SUM(A1:A2)").startsWith("'")).toBe(true);
    expect(safeExcelText("+cmd").startsWith("'")).toBe(true);
    expect(safeExcelText("@import").startsWith("'")).toBe(true);
    expect(safeExcelText("Nội dung bình thường")).toBe("Nội dung bình thường");
  });
});
