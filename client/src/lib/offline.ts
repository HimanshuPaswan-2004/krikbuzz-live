import type { MatchDetailPayload } from '../types';

const SNAPSHOT_KEY = 'krikbuzz_offline_snapshot_v1';

export interface OfflineSnapshot {
  savedAt: string;
  detail: MatchDetailPayload;
}

export function saveOfflineSnapshot(detail: MatchDetailPayload): void {
  try {
    const payload: OfflineSnapshot = {
      savedAt: new Date().toISOString(),
      detail,
    };
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage limits
  }
}

export function loadOfflineSnapshot(): OfflineSnapshot | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as OfflineSnapshot;
  } catch {
    return null;
  }
}
