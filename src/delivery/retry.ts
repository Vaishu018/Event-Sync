export interface RetryOptions {
  maxAttempts: number;
  baseDelayMs: number;
  /** Injectable so tests don't wait through real exponential-backoff delays. */
  sleep?: (ms: number) => Promise<void>;
}

export interface RetryOutcome<T> {
  result: T;
  attempts: number;
}

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Retries `fn` with exponential backoff until `isSuccess` passes or `maxAttempts` is reached. */
export async function withRetry<T>(
  fn: () => Promise<T>,
  isSuccess: (result: T) => boolean,
  options: RetryOptions
): Promise<RetryOutcome<T>> {
  const sleep = options.sleep ?? defaultSleep;
  let attempt = 0;
  let lastResult: T;

  for (;;) {
    attempt++;
    lastResult = await fn();
    if (isSuccess(lastResult) || attempt >= options.maxAttempts) {
      return { result: lastResult, attempts: attempt };
    }
    const delay = options.baseDelayMs * 2 ** (attempt - 1);
    await sleep(delay);
  }
}
