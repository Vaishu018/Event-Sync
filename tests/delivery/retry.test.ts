import { describe, expect, it } from "vitest";
import { withRetry } from "../../src/delivery/retry.js";

describe("withRetry", () => {
  it("returns immediately on first success without sleeping", async () => {
    let calls = 0;
    const sleeps: number[] = [];
    const { result, attempts } = await withRetry(
      async () => {
        calls++;
        return { success: true };
      },
      (r) => r.success,
      { maxAttempts: 3, baseDelayMs: 100, sleep: async (ms) => void sleeps.push(ms) }
    );
    expect(calls).toBe(1);
    expect(attempts).toBe(1);
    expect(sleeps).toEqual([]);
    expect(result.success).toBe(true);
  });

  it("retries with exponential backoff until success", async () => {
    let calls = 0;
    const sleeps: number[] = [];
    const { attempts } = await withRetry(
      async () => {
        calls++;
        return { success: calls >= 3 };
      },
      (r) => r.success,
      { maxAttempts: 5, baseDelayMs: 100, sleep: async (ms) => void sleeps.push(ms) }
    );
    expect(calls).toBe(3);
    expect(attempts).toBe(3);
    expect(sleeps).toEqual([100, 200]);
  });

  it("gives up after maxAttempts and returns the last failing result", async () => {
    let calls = 0;
    const { result, attempts } = await withRetry(
      async () => {
        calls++;
        return { success: false };
      },
      (r) => r.success,
      { maxAttempts: 3, baseDelayMs: 10, sleep: async () => {} }
    );
    expect(calls).toBe(3);
    expect(attempts).toBe(3);
    expect(result.success).toBe(false);
  });
});
