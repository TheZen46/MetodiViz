import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_RELEASE_URL = 'https://github.com/thezen46/metodiviz';

export function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function runGit(cwd, args, timeoutMs = 10000) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    timeout: timeoutMs,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function runNpm(cwd, args, timeoutMs = 120000) {
  if (process.platform === 'win32') {
    const comspec = process.env.ComSpec || 'cmd.exe';
    return execFileSync(comspec, ['/d', '/s', '/c', 'npm', ...args], {
      cwd,
      encoding: 'utf8',
      timeout: timeoutMs,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  }
  return execFileSync('npm', args, {
    cwd,
    encoding: 'utf8',
    timeout: timeoutMs,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function remoteToWebUrl(remoteUrl) {
  const trimmed = String(remoteUrl || '').trim();
  if (!trimmed) return DEFAULT_RELEASE_URL;
  if (trimmed.startsWith('git@github.com:')) {
    return `https://github.com/${trimmed.slice('git@github.com:'.length).replace(/\.git$/, '')}`;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/\.git$/, '');
  }
  return DEFAULT_RELEASE_URL;
}

function readLocalPackageJson(cwd) {
  try {
    const raw = fs.readFileSync(path.join(cwd, 'package.json'), 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function readDepsSnapshot(cwd) {
  const pkgPath = path.join(cwd, 'package.json');
  const lockPath = path.join(cwd, 'package-lock.json');
  return {
    pkg: fs.existsSync(pkgPath) ? fs.readFileSync(pkgPath, 'utf8') : '',
    lock: fs.existsSync(lockPath) ? fs.readFileSync(lockPath, 'utf8') : '',
  };
}

export function checkForUpdates(cwd, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? 8000;
  const localPkg = readLocalPackageJson(cwd);
  const currentVersion = typeof localPkg.version === 'string' ? localPkg.version : '0.0.0';

  let branch = 'main';
  let localSha = '';
  let releaseUrl = DEFAULT_RELEASE_URL;

  try {
    branch = runGit(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'], timeoutMs).trim() || 'main';
    localSha = runGit(cwd, ['rev-parse', '--short', 'HEAD'], timeoutMs).trim();
  } catch {
    return {
      supported: false,
      canAutoApply: false,
      status: 'offline',
      currentVersion,
      latestVersion: currentVersion,
      commitsBehind: 0,
      localSha: '',
      remoteSha: '',
      branch,
      changelog: [],
      releaseUrl,
      hasLocalTrackedChanges: false,
    };
  }

  try {
    const rawRemote = runGit(cwd, ['remote', 'get-url', 'origin'], timeoutMs);
    releaseUrl = remoteToWebUrl(rawRemote);
  } catch {
    releaseUrl = DEFAULT_RELEASE_URL;
  }

  const hasLocalTrackedChanges =
    runGit(cwd, ['status', '--porcelain', '--untracked-files=no'], timeoutMs).trim().length > 0;

  try {
    runGit(cwd, ['fetch', 'origin', '--quiet'], timeoutMs);
  } catch (err) {
    return {
      supported: true,
      canAutoApply: false,
      status: 'offline',
      currentVersion,
      latestVersion: currentVersion,
      commitsBehind: 0,
      localSha,
      remoteSha: localSha,
      branch,
      changelog: [],
      releaseUrl,
      hasLocalTrackedChanges,
      error: err instanceof Error ? err.message : 'Fetch fallito',
    };
  }

  let remoteSha = localSha;
  let commitsBehind = 0;
  let latestVersion = currentVersion;
  let changelog = [];

  try {
    remoteSha = runGit(cwd, ['rev-parse', '--short', `origin/${branch}`], timeoutMs).trim();
    commitsBehind =
      Number.parseInt(
        runGit(cwd, ['rev-list', '--count', `HEAD..origin/${branch}`], timeoutMs).trim(),
        10
      ) || 0;

    if (commitsBehind > 0) {
      try {
        const remotePkgRaw = runGit(cwd, ['show', `origin/${branch}:package.json`], timeoutMs);
        const remotePkg = JSON.parse(remotePkgRaw);
        if (typeof remotePkg.version === 'string') latestVersion = remotePkg.version;
      } catch {
        latestVersion = currentVersion;
      }

      try {
        const rawLog = runGit(
          cwd,
          ['log', `HEAD..origin/${branch}`, '--pretty=format:%s', '-n', '6'],
          timeoutMs
        );
        changelog = rawLog
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
      } catch {
        changelog = [];
      }
    }
  } catch {
    commitsBehind = 0;
  }

  let status = 'up-to-date';
  let canAutoApply = false;
  if (commitsBehind > 0) {
    if (hasLocalTrackedChanges) {
      status = 'dirty-worktree';
      canAutoApply = false;
    } else {
      status = 'update-available';
      canAutoApply = true;
    }
  }

  return {
    supported: true,
    canAutoApply,
    status,
    currentVersion,
    latestVersion,
    commitsBehind,
    localSha,
    remoteSha,
    branch,
    changelog,
    releaseUrl,
    hasLocalTrackedChanges,
  };
}

export function applyUpdate(cwd, opts = {}) {
  const timeoutMs = opts.timeoutMs ?? 15000;

  let hasDirty = false;
  try {
    hasDirty =
      runGit(cwd, ['status', '--porcelain', '--untracked-files=no'], timeoutMs).trim().length > 0;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Repository Git non valido.',
    };
  }

  if (hasDirty) {
    return {
      ok: false,
      error:
        'Modifiche locali presenti su file tracciati: aggiornamento automatico bloccato per sicurezza.',
    };
  }

  let backupPath = null;
  if (typeof opts.userBackupJson === 'string' && opts.userBackupJson.trim().length > 0) {
    const backupDir = path.join(cwd, '.metodiviz-user-data');
    fs.mkdirSync(backupDir, { recursive: true });
    backupPath = path.join(backupDir, 'pre-update-backup.json');
    fs.writeFileSync(backupPath, opts.userBackupJson, 'utf8');
  }

  const branch = runGit(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'], timeoutMs).trim() || 'main';
  const beforeDeps = readDepsSnapshot(cwd);

  try {
    runGit(cwd, ['pull', '--ff-only', 'origin', branch], Math.max(timeoutMs, 20000));
  } catch (err) {
    return {
      ok: false,
      backupPath,
      error:
        err instanceof Error
          ? `Impossibile eseguire git pull fast-forward: ${err.message}`
          : 'Impossibile completare git pull.',
    };
  }

  const afterDeps = readDepsSnapshot(cwd);
  let depsUpdated = false;
  if (
    !opts.skipInstall &&
    (beforeDeps.pkg !== afterDeps.pkg || beforeDeps.lock !== afterDeps.lock)
  ) {
    try {
      runNpm(cwd, ['install']);
      depsUpdated = true;
    } catch (err) {
      return {
        ok: false,
        backupPath,
        error:
          err instanceof Error
            ? `Aggiornamento scaricato, ma npm install ha dato errore: ${err.message}`
            : 'Errore durante npm install.',
      };
    }
  }

  let rebuilt = false;
  if (opts.rebuildDist && !opts.skipBuild) {
    try {
      runNpm(cwd, ['run', 'build']);
      rebuilt = true;
    } catch (err) {
      return {
        ok: false,
        backupPath,
        depsUpdated,
        error:
          err instanceof Error
            ? `Aggiornamento scaricato, ma build fallita: ${err.message}`
            : 'Errore durante build.',
      };
    }
  }

  const updatedPkg = readLocalPackageJson(cwd);
  const updatedVersion = typeof updatedPkg.version === 'string' ? updatedPkg.version : '0.0.0';

  return {
    ok: true,
    updatedVersion,
    backupPath,
    depsUpdated,
    rebuilt,
  };
}
