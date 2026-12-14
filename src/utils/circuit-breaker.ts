/**
 * Lightweight Circuit Breaker with in-memory stale-while-fallback caching.
 * Prevents hammering failing upstream APIs and preserves last-known-good data.
 */

export type BreakerDataMode = 'live' | 'cached' | 'unavailable';

export interface BreakerDataState {
  mode: BreakerDataMode;
  timestamp: number | null;
  lastError?: string;
}

export interface CircuitBreakerOptions {
  name: string;
  maxFailures?: number;
  cooldownMs?: number;
  cacheTtlMs?: number;
}

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

export class CircuitBreaker<T> {
  private readonly name: string;
  private readonly maxFailures: number;
  private readonly cooldownMs: number;
  private readonly cacheTtlMs: number;

  private failures = 0;
  private cooldownUntil = 0;
  private lastError?: string;
  private cache = new Map<string, CacheEntry<T>>();
  private inFlight = new Map<string, Promise<T | null>>();
  private lastState: BreakerDataState = { mode: 'unavailable', timestamp: null };

  constructor(options: CircuitBreakerOptions) {
    this.name = options.name;
    this.maxFailures = options.maxFailures ?? 2;
    this.cooldownMs = options.cooldownMs ?? 3 * 60_000; // 3 minutes
    this.cacheTtlMs = options.cacheTtlMs ?? 5 * 60_000; // 5 minutes
  }

  public getState(): BreakerDataState {
    return { ...this.lastState };
  }

  public isOnCooldown(): boolean {
    return Date.now() < this.cooldownUntil;
  }

  public reset(): void {
    this.failures = 0;
    this.cooldownUntil = 0;
    this.lastError = undefined;
  }

  public async execute(fn: () => Promise<T>, cacheKey = '__default__'): Promise<T | null> {
    const now = Date.now();
    const cached = this.cache.get(cacheKey);

    if (cached && now - cached.timestamp < this.cacheTtlMs) {
      this.lastState = { mode: 'cached', timestamp: cached.timestamp };
      return cached.data;
    }

    if (this.isOnCooldown()) {
      if (cached) {
        this.lastState = { mode: 'cached', timestamp: cached.timestamp, lastError: this.lastError };
        return cached.data;
      }
      this.lastState = { mode: 'unavailable', timestamp: null, lastError: this.lastError };
      return null;
    }

    const existing = this.inFlight.get(cacheKey);
    if (existing) return existing;

    const promise = (async (): Promise<T | null> => {
      try {
        const data = await fn();
        const ts = Date.now();
        this.failures = 0;
        this.cooldownUntil = 0;
        this.lastError = undefined;
        this.cache.set(cacheKey, { data, timestamp: ts });
        this.lastState = { mode: 'live', timestamp: ts };
        return data;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.failures += 1;
        this.lastError = msg;
        if (this.failures >= this.maxFailures) {
          this.cooldownUntil = Date.now() + this.cooldownMs;
          console.warn(`[CircuitBreaker:${this.name}] Opened cooldown (${this.cooldownMs}ms) after ${this.failures} failures: ${msg}`);
        } else {
          console.warn(`[CircuitBreaker:${this.name}] Failure ${this.failures}/${this.maxFailures}: ${msg}`);
        }
        if (cached) {
          this.lastState = { mode: 'cached', timestamp: cached.timestamp, lastError: msg };
          return cached.data;
        }
        this.lastState = { mode: 'unavailable', timestamp: null, lastError: msg };
        return null;
      } finally {
        this.inFlight.delete(cacheKey);
      }
    })();

    this.inFlight.set(cacheKey, promise);
    return promise;
  }
}
