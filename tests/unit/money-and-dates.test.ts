import { describe, expect, it } from "vitest";
import { formatPaiseToInr, parseInrToPaise } from "@/lib/utils/money";
import { getIstMonthKey, getIstMonthRangeUtc, istDatetimeLocalToUtcIso } from "@/lib/utils/dates";
import { escapeSpreadsheetFormula, toSafeCsvCell } from "@/lib/security/sanitize";

describe("money utilities (integer paise)", () => {
  it("parses INR strings to exact integer paise without floating-point drift", () => {
    expect(parseInrToPaise("19.99")).toBe(1999);
    expect(parseInrToPaise("₹1,25,000.50")).toBe(12500050);
    expect(parseInrToPaise("500")).toBe(50000);
    expect(parseInrToPaise("0.1")).toBe(10);
    expect(parseInrToPaise("-42.05")).toBe(-4205);
  });

  it("rejects more than two decimal places", () => {
    expect(() => parseInrToPaise("10.123")).toThrow();
  });

  it("formats paise using Indian numbering system", () => {
    expect(formatPaiseToInr(500000)).toBe("₹5,000");
    expect(formatPaiseToInr(12500050)).toBe("₹1,25,000.50");
    expect(formatPaiseToInr(-25000)).toBe("-₹250");
    expect(formatPaiseToInr(15000, { mask: true })).toBe("₹•••••");
  });
});

describe("Asia/Kolkata date utilities", () => {
  it("maps UTC timestamps near midnight IST to the correct IST month", () => {
    // 2026-11-30T19:00:00Z is 2026-12-01T00:30:00+05:30 (December in IST!)
    expect(getIstMonthKey("2026-11-30T19:00:00.000Z")).toBe("2026-12");
    const range = getIstMonthRangeUtc("2026-12");
    expect(range.startUtc).toBe("2026-11-30T18:30:00.000Z");
    expect(range.endUtc).toBe("2026-12-31T18:29:59.999Z");
  });

  it("converts IST datetime-local string to UTC ISO", () => {
    expect(istDatetimeLocalToUtcIso("2026-12-10T16:30")).toBe("2026-12-10T11:00:00.000Z");
  });
});

describe("spreadsheet & CSV formula injection protection", () => {
  it("neutralizes leading formula triggers", () => {
    expect(escapeSpreadsheetFormula("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(escapeSpreadsheetFormula("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");
    expect(escapeSpreadsheetFormula("-100")).toBe("'-100");
    expect(escapeSpreadsheetFormula("@import")).toBe("'@import");
    expect(escapeSpreadsheetFormula("Swiggy Order")).toBe("Swiggy Order");
    expect(toSafeCsvCell('=1+1,"hi"')).toBe('"\'=1+1,""hi"""');
  });
});
