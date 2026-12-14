const STORAGE_KEY = "carnival-games-total-stars";

let memoryStars = 0;

/**
 * Reads the cumulative star count across all mini-games. Safe when browsers
 * block localStorage (private browsing or sandboxed iframes).
 */
export function getTotalStars(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      const parsed = Number.parseInt(raw, 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        memoryStars = parsed;
      }
    }
  } catch {
    // localStorage blocked; fall back to in-memory counter
  }
  return memoryStars;
}

/**
 * Adds stars to the persistent total and returns the updated count.
 */
export function addTotalStars(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return getTotalStars();
  const next = getTotalStars() + Math.round(amount);
  memoryStars = next;
  try {
    localStorage.setItem(STORAGE_KEY, String(next));
  } catch {
    // ignore storage errors; memoryStars keeps the session total
  }
  return next;
}
