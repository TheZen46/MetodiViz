declare module 'node:child_process' {
  export function execFileSync(
    file: string,
    args?: readonly string[],
    options?: Record<string, unknown>
  ): string;
}

declare module 'node:fs' {
  export function mkdtempSync(prefix: string): string;
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void;
  export function writeFileSync(path: string, data: string, encoding?: string): void;
  export function readFileSync(path: string, encoding: string): string;
  export function existsSync(path: string): boolean;
}

declare module 'node:os' {
  export function tmpdir(): string;
}

declare module 'node:path' {
  export function join(...paths: string[]): string;
}

declare module '../scripts/updaterCore.mjs' {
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
}
