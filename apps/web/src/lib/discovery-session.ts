/**
 * Browser discovery-session helpers for controlled shelf rotation.
 *
 * - `sessionSeed` lives in sessionStorage so a new browsing session can receive
 *   a different selection without randomising on every React render.
 * - Recently shown volume ids live in localStorage so revisits can avoid
 *   immediate repeats where the candidate pool allows.
 * - `rotation` increments on a timer (see useDiscoveryRotation) and is part of
 *   the TanStack Query key + gateway query string.
 */

export const DISCOVERY_ROTATION_INTERVAL_MS = 2 * 60 * 1000;
export const DISCOVERY_RECENT_VOLUME_LIMIT = 80;
export const DISCOVERY_SESSION_STORAGE_KEY = 'libris.discovery.session.v1';
export const DISCOVERY_RECENT_STORAGE_KEY = 'libris.discovery.recent.v1';

export type DiscoverySessionState = {
  seed: string;
  rotation: number;
};

function canUseSessionStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined';
}

function canUseLocalStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function createSeed(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function readJson<T>(raw: string | null): T | null {
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function getOrCreateDiscoverySession(): DiscoverySessionState {
  if (!canUseSessionStorage()) {
    return { seed: 'ssr', rotation: 0 };
  }
  const existing = readJson<DiscoverySessionState>(
    window.sessionStorage.getItem(DISCOVERY_SESSION_STORAGE_KEY),
  );
  if (
    existing &&
    typeof existing.seed === 'string' &&
    existing.seed.length > 0 &&
    Number.isFinite(existing.rotation)
  ) {
    return {
      seed: existing.seed,
      rotation: Math.max(0, Math.trunc(existing.rotation)),
    };
  }
  const created: DiscoverySessionState = { seed: createSeed(), rotation: 0 };
  window.sessionStorage.setItem(
    DISCOVERY_SESSION_STORAGE_KEY,
    JSON.stringify(created),
  );
  return created;
}

export function persistDiscoverySession(state: DiscoverySessionState): void {
  if (!canUseSessionStorage()) {
    return;
  }
  window.sessionStorage.setItem(
    DISCOVERY_SESSION_STORAGE_KEY,
    JSON.stringify({
      seed: state.seed,
      rotation: Math.max(0, Math.trunc(state.rotation)),
    }),
  );
}

export function bumpDiscoveryRotation(
  current: DiscoverySessionState = getOrCreateDiscoverySession(),
): DiscoverySessionState {
  const next = {
    seed: current.seed,
    rotation: current.rotation + 1,
  };
  persistDiscoverySession(next);
  return next;
}

export function readRecentDiscoveryVolumeIds(): string[] {
  if (!canUseLocalStorage()) {
    return [];
  }
  const parsed = readJson<{ volumeIds?: unknown }>(
    window.localStorage.getItem(DISCOVERY_RECENT_STORAGE_KEY),
  );
  if (!parsed || !Array.isArray(parsed.volumeIds)) {
    return [];
  }
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const value of parsed.volumeIds) {
    if (typeof value !== 'string') {
      continue;
    }
    const id = value.trim();
    if (!id || seen.has(id)) {
      continue;
    }
    seen.add(id);
    ids.push(id);
  }
  return ids.slice(0, DISCOVERY_RECENT_VOLUME_LIMIT);
}

export function rememberDiscoveryVolumeIds(volumeIds: readonly string[]): string[] {
  const merged = [...volumeIds, ...readRecentDiscoveryVolumeIds()];
  const next: string[] = [];
  const seen = new Set<string>();
  for (const value of merged) {
    const id = value.trim();
    if (!id || seen.has(id)) {
      continue;
    }
    seen.add(id);
    next.push(id);
    if (next.length >= DISCOVERY_RECENT_VOLUME_LIMIT) {
      break;
    }
  }
  if (canUseLocalStorage()) {
    window.localStorage.setItem(
      DISCOVERY_RECENT_STORAGE_KEY,
      JSON.stringify({ volumeIds: next }),
    );
  }
  return next;
}

/**
 * Deterministic Google startIndex offset for category View More pages so a new
 * session can land on a different provider window without randomising renders.
 */
export function discoverySessionStartOffset(
  seed: string,
  categoryId: string,
  modulus = 24,
): number {
  const token = `${seed}:${categoryId}`;
  let hash = 2166136261;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const safeModulus = Math.max(1, Math.trunc(modulus));
  return (hash >>> 0) % safeModulus;
}
