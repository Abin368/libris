/**
 * Whether switching auth identity should wipe the React Query cache.
 *
 * Bootstrap/login moves `null → userId`. Clearing on that transition races
 * in-flight queries that mounted after AuthGate opened and can leave active
 * observers stuck with `isLoading: true` forever.
 *
 * Clear on logout (`userId → null`) and real account switches only.
 */
export function shouldClearQueryCacheOnUserChange(
  previousUserId: string | null | undefined,
  nextUserId: string | null,
): boolean {
  if (previousUserId === undefined) {
    return false;
  }
  if (previousUserId === nextUserId) {
    return false;
  }
  return previousUserId != null;
}
