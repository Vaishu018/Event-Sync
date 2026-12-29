import { describe, expect, it } from "vitest";
import { parseArgs } from "../src/cli/deliver.js";

describe("deliver CLI parseArgs", () => {
  it("parses a valid DD/MM/YYYY date into internal YYYY-MM-DD form", () => {
    expect(parseArgs(["--date", "22/07/2026"])).toEqual({ date: "2026-07-22" });
  });

  it("parses the documented example date", () => {
    expect(parseArgs(["--date", "01/01/2000"])).toEqual({ date: "2000-01-01" });
  });

  it("rejects a missing date", () => {
    expect(() => parseArgs([])).toThrow(/Usage: deliver --date DD\/MM\/YYYY/);
  });

  it("rejects the old YYYY-MM-DD format", () => {
    expect(() => parseArgs(["--date", "2026-07-22"])).toThrow(/expected DD\/MM\/YYYY/);
  });

  it("rejects a date with the wrong separator", () => {
    expect(() => parseArgs(["--date", "22-07-2026"])).toThrow(/expected DD\/MM\/YYYY/);
  });

  it("rejects a date with month and day swapped beyond 12", () => {
    expect(() => parseArgs(["--date", "13/13/2026"])).toThrow(/not a real calendar date/);
  });

  it("rejects a nonexistent calendar date (Feb 30)", () => {
    expect(() => parseArgs(["--date", "30/02/2026"])).toThrow(/not a real calendar date/);
  });

  it("accepts Feb 29 on a leap year and rejects it on a non-leap year", () => {
    expect(parseArgs(["--date", "29/02/2024"])).toEqual({ date: "2024-02-29" });
    expect(() => parseArgs(["--date", "29/02/2026"])).toThrow(/not a real calendar date/);
  });
});
