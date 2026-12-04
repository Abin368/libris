import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  bumpDiscoveryRotation,
  DISCOVERY_RECENT_STORAGE_KEY,
  DISCOVERY_SESSION_STORAGE_KEY,
  discoverySessionStartOffset,
  getOrCreateDiscoverySession,
  readRecentDiscoveryVolumeIds,
  rememberDiscoveryVolumeIds,
} from '@/lib/discovery-session';

describe('discovery-session', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a stable session seed and persists rotation bumps', () => {
    const first = getOrCreateDiscoverySession();
    const again = getOrCreateDiscoverySession();
    expect(again.seed).toBe(first.seed);
    expect(again.rotation).toBe(0);

    const bumped = bumpDiscoveryRotation(first);
    expect(bumped.rotation).toBe(1);
    expect(bumped.seed).toBe(first.seed);
    expect(
      JSON.parse(window.sessionStorage.getItem(DISCOVERY_SESSION_STORAGE_KEY)!)
        .rotation,
    ).toBe(1);
  });

  it('can produce a different seed for a new browsing session', () => {
    const first = getOrCreateDiscoverySession();
    window.sessionStorage.clear();
    const second = getOrCreateDiscoverySession();
    expect(second.seed).not.toBe(first.seed);
  });

  it('remembers recent volume ids without duplicates', () => {
    rememberDiscoveryVolumeIds(['a', 'b', 'a']);
    rememberDiscoveryVolumeIds(['b', 'c']);
    expect(readRecentDiscoveryVolumeIds()).toEqual(['b', 'c', 'a']);
    expect(
      JSON.parse(window.localStorage.getItem(DISCOVERY_RECENT_STORAGE_KEY)!)
        .volumeIds,
    ).toEqual(['b', 'c', 'a']);
  });

  it('derives a deterministic category start offset from the session seed', () => {
    const offsetA = discoverySessionStartOffset('seed-a', 'latest-releases');
    const offsetB = discoverySessionStartOffset('seed-b', 'latest-releases');
    expect(offsetA).toBe(discoverySessionStartOffset('seed-a', 'latest-releases'));
    expect(offsetA).not.toBe(offsetB);
  });
});
