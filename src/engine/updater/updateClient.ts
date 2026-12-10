export type UpdateStatus = 'up-to-date' | 'update-available' | 'dirty-worktree' | 'offline';

export interface UpdateCheckResult {
  supported: boolean;
  canAutoApply: boolean;
  status: UpdateStatus;
  currentVersion: string;
  latestVersion: string;
  commitsBehind: number;
  localSha?: string;
  remoteSha?: string;
  branch?: string;
  changelog: string[];
  releaseUrl: string;
  hasLocalTrackedChanges: boolean;
  error?: string;
}

export interface UpdateApplyResult {
  ok: boolean;
  updatedVersion?: string;
  backupPath?: string | null;
  depsUpdated?: boolean;
  rebuilt?: boolean;
  error?: string;
}

export const USER_STORAGE_KEYS = [
  'metodiviz.mastery.v1',
  'metodiviz.studied.v1',
  'metodiviz.notes.v1',
  'metodiviz.savedScenes.v1',
  'metodiviz.sandboxDraft.v1',
  'metodiviz.activeMode.v1',
  'metodiviz.lastProof.v1',
  'metodiviz.theme.v1',
  'metodiviz.splitWidth.v1',
  'metodiviz.3dColorMode.v1',
  'metodiviz.complexColorMode.v1',
] as const;

const SKIPPED_UPDATE_KEY = 'metodiviz.skippedUpdate.v1';
const SESSION_BACKUP_KEY = 'metodiviz.preUpdateSession.v1';
const GITHUB_PACKAGE_API = 'https://api.github.com/repos/thezen46/metodiviz/contents/package.json';
const DEFAULT_RELEASE_URL = 'https://github.com/thezen46/metodiviz';

export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

export function getUpdateTargetKey(info: UpdateCheckResult): string {
  return `${info.latestVersion}:${info.remoteSha ?? ''}`;
}

export function isUpdateSkipped(targetKey: string): boolean {
  try {
    return window.localStorage.getItem(SKIPPED_UPDATE_KEY) === targetKey;
  } catch {
    return false;
  }
}

export function skipUpdateTarget(targetKey: string): void {
  try {
    window.localStorage.setItem(SKIPPED_UPDATE_KEY, targetKey);
  } catch {
    // Ignore storage errors
  }
}

export function collectUserStorageSnapshot(
  storage: Pick<Storage, 'getItem'> = window.localStorage
): Record<string, string> {
  const snapshot: Record<string, string> = {};
  for (const key of USER_STORAGE_KEYS) {
    try {
      const val = storage.getItem(key);
      if (val !== null) snapshot[key] = val;
    } catch {
      // Ignore storage access errors
    }
  }
  return snapshot;
}

export function restoreUserStorageSnapshot(
  snapshot: Record<string, string>,
  storage: Pick<Storage, 'getItem' | 'setItem'> = window.localStorage
): number {
  let restored = 0;
  for (const key of USER_STORAGE_KEYS) {
    const val = snapshot[key];
    if (typeof val !== 'string') continue;
    try {
      if (storage.getItem(key) === null) {
        storage.setItem(key, val);
        restored++;
      }
    } catch {
      // Ignore storage quota errors
    }
  }
  return restored;
}

export function savePreUpdateSessionSnapshot(): void {
  try {
    const snap = collectUserStorageSnapshot();
    window.sessionStorage.setItem(SESSION_BACKUP_KEY, JSON.stringify(snap));
  } catch {
    // Ignore session storage errors
  }
}

export function restorePreUpdateSessionIfNeeded(): void {
  try {
    const raw = window.sessionStorage.getItem(SESSION_BACKUP_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      restoreUserStorageSnapshot(parsed as Record<string, string>);
    }
    window.sessionStorage.removeItem(SESSION_BACKUP_KEY);
  } catch {
    // Ignore errors
  }
}

export function buildFullUserBackupJson(
  storage: Pick<Storage, 'getItem'> = window.localStorage
): string {
  const safeParse = (key: string, fallback: unknown) => {
    try {
      const raw = storage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  };
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      mastery: safeParse('metodiviz.mastery.v1', {}),
      notes: safeParse('metodiviz.notes.v1', {}),
      savedScenes: safeParse('metodiviz.savedScenes.v1', []),
      storageSnapshot: collectUserStorageSnapshot(storage),
    },
    null,
    2
  );
}

export async function checkAppUpdate(currentVersion: string): Promise<UpdateCheckResult> {
  // 1. Try local Vite dev/preview updater middleware
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8500);
    const res = await fetch('/api/updater/check', {
      cache: 'no-store',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      return (await res.json()) as UpdateCheckResult;
    }
  } catch {
    // Fallback to GitHub remote check below
  }

  // 2. Fallback read-only check via GitHub API (for static builds without local server)
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 6000);
    const res = await fetch(GITHUB_PACKAGE_API, {
      cache: 'no-store',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as { content?: string };
      if (typeof data.content === 'string') {
        const pkgJson = atob(data.content.replace(/\s+/g, ''));
        const remotePkg = JSON.parse(pkgJson) as { version?: string };
        const latestVersion =
          typeof remotePkg.version === 'string' ? remotePkg.version : currentVersion;
        const newer = compareSemver(latestVersion, currentVersion) > 0;
        return {
          supported: true,
          canAutoApply: false,
          status: newer ? 'update-available' : 'up-to-date',
          currentVersion,
          latestVersion,
          commitsBehind: newer ? 1 : 0,
          changelog: [],
          releaseUrl: DEFAULT_RELEASE_URL,
          hasLocalTrackedChanges: false,
        };
      }
    }
  } catch {
    // Offline or blocked
  }

  return {
    supported: false,
    canAutoApply: false,
    status: 'offline',
    currentVersion,
    latestVersion: currentVersion,
    commitsBehind: 0,
    changelog: [],
    releaseUrl: DEFAULT_RELEASE_URL,
    hasLocalTrackedChanges: false,
  };
}

export async function applyAppUpdate(backupJson: string): Promise<UpdateApplyResult> {
  savePreUpdateSessionSnapshot();
  const res = await fetch('/api/updater/apply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ backupJson }),
  });
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    return {
      ok: false,
      error: 'Endpoint di aggiornamento automatico non disponibile su questo server.',
    };
  }
  return (await res.json()) as UpdateApplyResult;
}
