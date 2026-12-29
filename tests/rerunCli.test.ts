import { describe, expect, it } from "vitest";
import { parseArgs } from "../src/cli/rerun.js";

describe("rerun CLI parseArgs", () => {
  it("parses a date with a single timezone", () => {
    expect(parseArgs(["--date", "2026-02-28", "--timezone", "America/New_York"])).toEqual({
      date: "2026-02-28",
      timezones: ["America/New_York"],
    });
  });

  it("parses a comma-separated list of timezones", () => {
    expect(parseArgs(["--date", "2026-02-28", "--timezone", "UTC, Asia/Tokyo"])).toEqual({
      date: "2026-02-28",
      timezones: ["UTC", "Asia/Tokyo"],
    });
  });

  it("parses --all-timezones", () => {
    expect(parseArgs(["--date", "2026-02-28", "--all-timezones"])).toEqual({
      date: "2026-02-28",
      timezones: "all",
    });
  });

  it("rejects a missing date", () => {
    expect(() => parseArgs(["--timezone", "UTC"])).toThrow(/Usage/);
  });

  it("rejects a malformed date", () => {
    expect(() => parseArgs(["--date", "02-28-2026", "--timezone", "UTC"])).toThrow(/Usage/);
  });

  it("rejects when neither --timezone nor --all-timezones is given", () => {
    expect(() => parseArgs(["--date", "2026-02-28"])).toThrow(/Usage/);
  });
});
