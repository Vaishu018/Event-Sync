import { describe, expect, it } from "vitest";
import { parseArgs } from "../src/cli/sendReminders.js";

describe("sendReminders parseArgs", () => {
  it("parses --weekly", () => {
    expect(parseArgs(["--weekly"])).toEqual({ mode: "weekly" });
  });

  it("parses --daily", () => {
    expect(parseArgs(["--daily"])).toEqual({ mode: "daily" });
  });

  it("throws when neither flag is given", () => {
    expect(() => parseArgs([])).toThrow(/Usage/);
  });
});
