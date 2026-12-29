import { describe, expect, it } from "vitest";
import { runWithConcurrency } from "../src/concurrency.js";

describe("runWithConcurrency", () => {
  it("preserves output order regardless of completion order", async () => {
    const delays = [30, 10, 20, 5];
    const results = await runWithConcurrency(
      delays,
      (delay, index) => new Promise<number>((resolve) => setTimeout(() => resolve(index), delay)),
      { concurrency: 4 }
    );
    expect(results).toEqual([0, 1, 2, 3]);
  });

  it("never exceeds the configured concurrency limit", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const items = Array.from({ length: 20 }, (_, i) => i);

    await runWithConcurrency(
      items,
      async () => {
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 5));
        inFlight--;
      },
      { concurrency: 3 }
    );

    expect(maxInFlight).toBeLessThanOrEqual(3);
  });

  it("isolates one item's rejection from the others when the worker itself catches its own errors", async () => {
    const items = [1, 2, 3, 4, 5];
    const results = await runWithConcurrency(
      items,
      async (item) => {
        if (item === 3) return { ok: false };
        return { ok: true };
      },
      { concurrency: 2 }
    );
    expect(results.filter((r) => r.ok)).toHaveLength(4);
    expect(results.filter((r) => !r.ok)).toHaveLength(1);
  });

  it("handles an empty item list without dividing by zero or hanging", async () => {
    const results = await runWithConcurrency([], async () => "unreachable", { concurrency: 5 });
    expect(results).toEqual([]);
  });

  it("falls back to concurrency=1 instead of silently processing zero items when given NaN", async () => {
    // Reproduces what happens with a malformed RENDER_CONCURRENCY/DELIVERY_CONCURRENCY
    // env var, e.g. Number("not-a-number") -- previously this produced zero workers
    // and every item was silently skipped rather than processed or erroring.
    const results = await runWithConcurrency([1, 2, 3], async (x) => x * 2, { concurrency: NaN });
    expect(results).toEqual([2, 4, 6]);
  });

  it("clamps concurrency to the number of items", async () => {
    let maxInFlight = 0;
    let inFlight = 0;
    await runWithConcurrency(
      [1, 2],
      async () => {
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 5));
        inFlight--;
      },
      { concurrency: 50 }
    );
    expect(maxInFlight).toBe(2);
  });
});
