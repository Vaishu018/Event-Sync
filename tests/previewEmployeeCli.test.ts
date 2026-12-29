import { describe, expect, it } from "vitest";
import { parseArgs } from "../src/cli/previewEmployee.js";

describe("preview-employee CLI parseArgs", () => {
  it("parses a bare employee id", () => {
    expect(parseArgs(["abc-123"])).toEqual({ employeeId: "abc-123" });
  });

  it("rejects a missing argument", () => {
    expect(() => parseArgs([])).toThrow(/Usage/);
  });

  it("rejects something that looks like a flag instead of an id", () => {
    expect(() => parseArgs(["--help"])).toThrow(/Usage/);
  });
});
