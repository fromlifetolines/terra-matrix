/**
 * Timeout & AbortSignal utilities for resilient network requests.
 * Prevents hanging fetches from leaving UI panels stuck in loading state.
 */

export class TimeoutError extends Error {
  public readonly label: string;
  public readonly timeoutMs: number;

  constructor(label: string, timeoutMs: number) {
    super(`[${label}] timed out after ${timeoutMs}ms`);
    this.name = 'TimeoutError';
    this.label = label;
    this.timeoutMs = timeoutMs;
  }
}

export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
  onTimeout?: () => void,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      if (onTimeout) {
        try {
          onTimeout();
        } catch {
          // Ignore callback error so reject path is preserved
        }
      }
      reject(new TimeoutError(label, ms));
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

export interface FetchWithTimeoutOptions extends RequestInit {
  timeoutMs?: number;
  label?: string;
}

/**
 * Fetch wrapper that enforces a hard deadline and aborts the underlying socket.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  options: FetchWithTimeoutOptions = {},
): Promise<Response> {
  const { timeoutMs = 10_000, label = typeof input === 'string' ? input : 'fetch', signal: externalSignal, ...init } = options;

  const controller = new AbortController();
  let abortedByExternal = false;

  const onExternalAbort = () => {
    abortedByExternal = true;
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    return await withTimeout(
      fetch(input, { ...init, signal: controller.signal }),
      timeoutMs,
      label,
      () => {
        if (!abortedByExternal) controller.abort(new TimeoutError(label, timeoutMs));
      },
    );
  } finally {
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
