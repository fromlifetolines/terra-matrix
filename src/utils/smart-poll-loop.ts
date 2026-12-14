/**
 * Visibility-aware polling loop with exponential backoff, jitter, and AbortSignal support.
 * Pauses or slows down when the browser tab is hidden and refreshes cleanly on resume.
 */

export type SmartPollReason = 'interval' | 'resume' | 'manual' | 'startup';

export interface SmartPollContext {
  signal: AbortSignal;
  reason: SmartPollReason;
  isHidden: boolean;
}

export interface SmartPollOptions {
  intervalMs: number;
  hiddenMultiplier?: number;
  pauseWhenHidden?: boolean;
  refreshOnVisible?: boolean;
  runImmediately?: boolean;
  maxBackoffMultiplier?: number;
  jitterFraction?: number;
  onError?: (error: unknown) => void;
}

export interface SmartPollLoopHandle {
  stop: () => void;
  trigger: () => void;
  isActive: () => boolean;
}

function isAbortError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { name?: string }).name === 'AbortError');
}

function isDocumentHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

export function startSmartPollLoop(
  poll: (ctx: SmartPollContext) => Promise<boolean | void> | boolean | void,
  opts: SmartPollOptions,
): SmartPollLoopHandle {
  const intervalMs = Math.max(1_000, Math.round(opts.intervalMs));
  const hiddenMultiplier = Math.max(1, opts.hiddenMultiplier ?? 6);
  const pauseWhenHidden = opts.pauseWhenHidden ?? true;
  const refreshOnVisible = opts.refreshOnVisible ?? true;
  const runImmediately = opts.runImmediately ?? false;
  const maxBackoffMultiplier = Math.max(1, opts.maxBackoffMultiplier ?? 4);
  const jitterFraction = Math.max(0, opts.jitterFraction ?? 0.1);

  let active = true;
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let inFlight = false;
  let backoffMultiplier = 1;
  let activeController: AbortController | null = null;

  const clearTimer = () => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  };

  const computeDelay = (baseMs: number): number => {
    const jitter = baseMs * jitterFraction;
    return Math.max(500, Math.round(baseMs + (Math.random() * 2 - 1) * jitter));
  };

  const scheduleNext = () => {
    if (!active) return;
    clearTimer();
    const hidden = isDocumentHidden();
    if (hidden && pauseWhenHidden) return;
    const baseMs = hidden ? intervalMs * hiddenMultiplier : intervalMs * backoffMultiplier;
    timerId = setTimeout(() => {
      timerId = null;
      void runOnce('interval');
    }, computeDelay(baseMs));
  };

  const runOnce = async (reason: SmartPollReason): Promise<void> => {
    if (!active) return;
    const hidden = isDocumentHidden();
    if (hidden && pauseWhenHidden) return;
    if (inFlight) {
      scheduleNext();
      return;
    }

    inFlight = true;
    const controller = new AbortController();
    activeController = controller;

    try {
      const result = await poll({ signal: controller.signal, reason, isHidden: hidden });
      if (result === false) {
        backoffMultiplier = Math.min(backoffMultiplier * 2, maxBackoffMultiplier);
      } else {
        backoffMultiplier = 1;
      }
    } catch (err) {
      if (!controller.signal.aborted && !isAbortError(err)) {
        backoffMultiplier = Math.min(backoffMultiplier * 2, maxBackoffMultiplier);
        opts.onError?.(err);
      }
    } finally {
      if (activeController === controller) activeController = null;
      inFlight = false;
      scheduleNext();
    }
  };

  const onVisibilityChange = () => {
    if (!active) return;
    if (isDocumentHidden()) {
      if (pauseWhenHidden) {
        clearTimer();
        activeController?.abort();
      } else {
        scheduleNext();
      }
      return;
    }
    if (refreshOnVisible) {
      clearTimer();
      void runOnce('resume');
    } else {
      scheduleNext();
    }
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  if (runImmediately) {
    void runOnce('startup');
  } else {
    scheduleNext();
  }

  return {
    stop: () => {
      if (!active) return;
      active = false;
      clearTimer();
      activeController?.abort();
      activeController = null;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    },
    trigger: () => {
      if (!active) return;
      clearTimer();
      void runOnce('manual');
    },
    isActive: () => active,
  };
}
