import { describe, expect, it } from "vitest";
import { formatDigestReadyMessage } from "../src/notifications.js";

describe("formatDigestReadyMessage", () => {
  it("pluralizes correctly for multiple posters", () => {
    expect(formatDigestReadyMessage("2026-07-22", "America/New_York", 3)).toBe(
      "Birthday digest ready for 2026-07-22 (America/New_York): 3 posters generated. Review at /digest/2026-07-22."
    );
  });

  it("uses singular phrasing for exactly one poster", () => {
    expect(formatDigestReadyMessage("2026-07-22", "UTC", 1)).toBe(
      "Birthday digest ready for 2026-07-22 (UTC): 1 poster generated. Review at /digest/2026-07-22."
    );
  });

  it("still produces a valid message when nobody has a birthday that day", () => {
    expect(formatDigestReadyMessage("2026-07-22", "UTC", 0)).toBe(
      "Birthday digest ready for 2026-07-22 (UTC): 0 posters generated. Review at /digest/2026-07-22."
    );
  });
});
