export function compareSemver(a: string, b: string): number;

export function checkForUpdates(
  cwd: string,
  opts?: { timeoutMs?: number }
): {
  supported: boolean;
  canAutoApply: boolean;
  status: 'up-to-date' | 'update-available' | 'dirty-worktree' | 'offline';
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
};

export function applyUpdate(
  cwd: string,
  opts?: {
    timeoutMs?: number;
    userBackupJson?: string;
    skipInstall?: boolean;
    skipBuild?: boolean;
    rebuildDist?: boolean;
  }
): {
  ok: boolean;
  updatedVersion?: string;
  backupPath?: string | null;
  depsUpdated?: boolean;
  rebuilt?: boolean;
  error?: string;
};
