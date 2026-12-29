export interface ConcurrencyOptions {
  concurrency: number;
}

/**
 * Runs `worker` over `items` with at most `concurrency` in flight at once,
 * preserving output order. Used to keep the daily render batch and the
 * delivery batch from degrading at large single-day volumes (PRD §8
 * scalability, §9 rate-limit risk).
 *
 * This helper itself does NOT provide per-item isolation — if `worker`
 * rejects, that rejection propagates out of `Promise.all` immediately,
 * aborting the whole batch with some items never processed. Isolation is
 * the caller's responsibility: both current callers (`PosterRenderer`,
 * `DeliveryService`) pass a `worker` that always catches its own errors and
 * resolves rather than rejects.
 */
export async function runWithConcurrency<T, R>(
  items: T[],
  worker: (item: T, index: number) => Promise<R>,
  options: ConcurrencyOptions
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  // Number.isFinite guards against NaN (e.g. Number("not-a-number") from a
  // malformed RENDER_CONCURRENCY/DELIVERY_CONCURRENCY env var) — without
  // this, Math.max(1, NaN) is NaN, Array.from({length: NaN}) silently
  // produces zero workers, and the entire batch no-ops without any error.
  const requestedConcurrency = Number.isFinite(options.concurrency) ? options.concurrency : 1;
  const concurrency = Math.max(1, Math.min(requestedConcurrency, items.length || 1));
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    for (;;) {
      const i = nextIndex++;
      if (i >= items.length) return;
      results[i] = await worker(items[i] as T, i);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, runWorker));
  return results;
}
