/**
 * Phase 20 — HSI history storage.
 *
 * Persists observed HSI values so the dashboard can draw a real trend graph
 * and the trend engine can compare the current score against a prior one.
 *
 * This module is deterministic and import-free so it can be exercised by the
 * repository's data-URL test harnesses. Every entry is an observation that
 * actually happened; nothing here synthesizes or interpolates a score, and no
 * entry is ever derived from a model, a probability table, or a prediction.
 *
 * Stored per point: timestamp, score, and the trend the engine reported for
 * that score (the trend the *surviving* score carried at the time it was
 * stored — never a recomputed or guessed value).
 */

export type HsiTrendDirection = 'RISING' | 'STEADY' | 'FALLING' | 'UNKNOWN';

/** One stored observation. `at` is an ISO-8601 UTC timestamp. */
export type HsiHistoryEntry = {
  at: string;
  score: number;
  /** The trend reported by the engine when this point was stored. */
  trend: HsiTrendDirection | null;
};

export const HSI_HISTORY_STORAGE_KEY = 'mesovortex_hsi_history_v1';
/** Longest retained window: Last Day. */
export const HSI_HISTORY_RETENTION_MS = 24 * 60 * 60 * 1000;
/** Bound memory: a 24 h window at one point per minute is 1 440 points. */
export const HSI_HISTORY_MAX_POINTS = 600;
/** Points identical in score within this window do not add a new entry. */
export const HSI_HISTORY_DEDUPE_MS = 60 * 1000;

export const HSI_HISTORY_WINDOWS = [
  { id: 'hour', label: 'Last Hour', minutes: 60 },
  { id: 'sixHours', label: 'Last Six Hours', minutes: 360 },
  { id: 'day', label: 'Last Day', minutes: 1440 },
] as const;

export type HsiHistoryWindowId = (typeof HSI_HISTORY_WINDOWS)[number]['id'];

export type HsiHistoryWindowSummary = {
  id: HsiHistoryWindowId;
  label: string;
  minutes: number;
  /** Points that fall inside the window, oldest first. */
  points: HsiHistoryEntry[];
  /** Observed span covered by those points, in minutes. Null with <2 points. */
  spanMinutes: number | null;
  sampleCount: number;
};

/** Parse an ISO timestamp or epoch-ms number. Returns null for junk. */
export function parseHistoryTime(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/**
 * Normalize a raw list: drop unusable rows, clamp scores, dedupe identical
 * timestamps (last write wins), and sort oldest → newest.
 */
export function normalizeHistory(raw: unknown): HsiHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const parsed: HsiHistoryEntry[] = [];
  for (const item of raw as unknown[]) {
    if (!item || typeof item !== 'object') continue;
    const at = parseHistoryTime((item as { at?: unknown }).at);
    if (at === null) continue;
    const rawScore = (item as { score?: unknown }).score;
    if (typeof rawScore !== 'number' || !Number.isFinite(rawScore)) continue;
    const trend = (item as { trend?: unknown }).trend;
    parsed.push({
      at: new Date(at).toISOString(),
      score: clampScore(rawScore),
      trend: typeof trend === 'string'
        ? (trend as HsiTrendDirection)
        : trend === null
          ? null
          : null,
    });
  }
  parsed.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const byTime = new Map<string, HsiHistoryEntry>();
  for (const entry of parsed) byTime.set(entry.at, entry);
  const unique: HsiHistoryEntry[] = [];
  byTime.forEach((entry) => { unique.push(entry); });
  return unique;
}

/** Drop points older than the retention window. Pure. */
export function pruneHistory(
  list: readonly HsiHistoryEntry[],
  nowMs: number,
  retentionMs: number = HSI_HISTORY_RETENTION_MS
): HsiHistoryEntry[] {
  return normalizeHistory(list).filter((entry) => {
    const at = Date.parse(entry.at);
    return nowMs - at <= retentionMs;
  });
}

/**
 * Append one observation. A repeat of the current score inside
 * HSI_HISTORY_DEDUPE_MS is ignored so a 10 s poll cannot bloat the series with
 * duplicates; every other distinct observation is kept, including a score that
 * is unchanged but separated in time from the previous one.
 */
export function appendHistoryPoint(
  list: readonly HsiHistoryEntry[],
  point: { at: string | number; score: number; trend?: HsiTrendDirection | null },
  nowMs: number = Date.parse(new Date().toISOString()),
  dedupeMs: number = HSI_HISTORY_DEDUPE_MS
): HsiHistoryEntry[] {
  const at = parseHistoryTime(point.at);
  if (at === null) return normalizeHistory(list);
  const base = normalizeHistory(list);
  const last = base[base.length - 1];
  if (last && last.score === clampScore(point.score) && nowMs - Date.parse(last.at) < dedupeMs) {
    return base;
  }
  const next = [...base, {
    at: new Date(at).toISOString(),
    score: clampScore(point.score),
    trend: point.trend ?? null,
  }];
  return next
    .slice(-HSI_HISTORY_MAX_POINTS)
    .filter((entry, index) => {
      if (index === 0) return true;
      return nowMs - Date.parse(entry.at) <= HSI_HISTORY_RETENTION_MS;
    });
}

/** Points inside [now - minutes, now], oldest first. */
export function windowHistory(
  list: readonly HsiHistoryEntry[],
  minutes: number,
  nowMs: number
): HsiHistoryEntry[] {
  const cutoff = nowMs - minutes * 60 * 1000;
  return normalizeHistory(list).filter((entry) => Date.parse(entry.at) >= cutoff);
}

export function historySpanMinutes(points: readonly HsiHistoryEntry[]): number | null {
  if (points.length < 2) return null;
  const first = Date.parse(points[0].at);
  const last = Date.parse(points[points.length - 1].at);
  const span = (last - first) / 60000;
  return Number.isFinite(span) && span > 0 ? Math.round(span * 10) / 10 : null;
}

/** Build every trend-graph window in one pass. */
export function buildHistoryWindows(
  list: readonly HsiHistoryEntry[],
  nowMs: number
): HsiHistoryWindowSummary[] {
  return HSI_HISTORY_WINDOWS.map((window) => {
    const points = windowHistory(list, window.minutes, nowMs);
    return {
      id: window.id,
      label: window.label,
      minutes: window.minutes,
      points,
      spanMinutes: historySpanMinutes(points),
      sampleCount: points.length,
    };
  });
}

/* ---------------------------------------------------------------------------
 * Browser persistence. Kept here so the pure functions above stay testable
 * without a DOM; localStorage access is guarded and never throws.
 * ------------------------------------------------------------------------- */

function readStorage(): HsiHistoryEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(HSI_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    return normalizeHistory(JSON.parse(raw));
  } catch {
    // Corrupt or unavailable storage is treated as "no history", never guessed.
    return [];
  }
}

function writeStorage(entries: HsiHistoryEntry[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(HSI_HISTORY_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Storage can be full or blocked; history is a convenience, not a truth source.
  }
}

/** Load persisted history, pruned to the retention window. */
export function loadHsiHistory(nowMs: number = Date.now()): HsiHistoryEntry[] {
  return pruneHistory(readStorage(), nowMs);
}

/** Append an observation and persist the pruned series. */
export function storeHsiHistoryPoint(
  point: { at: string | number; score: number; trend?: HsiTrendDirection | null },
  nowMs: number = Date.now()
): HsiHistoryEntry[] {
  const next = appendHistoryPoint(readStorage(), point, nowMs);
  writeStorage(next);
  return next;
}

/** Remove persisted history. Used by the dashboard's "clear history" action. */
export function clearHsiHistory(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(HSI_HISTORY_STORAGE_KEY);
  } catch {
    // Nothing to do; absence is the intended end state.
  }
}