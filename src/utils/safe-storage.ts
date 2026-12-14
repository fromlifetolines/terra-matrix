/**
 * Safe localStorage helpers that handle quota errors, private browsing restrictions,
 * and corrupted JSON payloads without crashing the application.
 */

export function safeGetItem(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    console.warn(`[safeStorage] Failed to write key "${key}":`, err);
    return false;
  }
}

export function loadJsonStorage<T>(key: string, fallback: T): T {
  const raw = safeGetItem(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(`[safeStorage] Corrupt JSON in "${key}", using fallback:`, err);
    return fallback;
  }
}

export function saveJsonStorage<T>(key: string, value: T): boolean {
  try {
    return safeSetItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[safeStorage] Failed to serialize "${key}":`, err);
    return false;
  }
}
