import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  USER_STORAGE_KEYS,
  collectUserStorageSnapshot,
  compareSemver,
  restoreUserStorageSnapshot,
} from '../src/engine/updater/updateClient';
import { applyUpdate, checkForUpdates } from '../scripts/updaterCore.mjs';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('updater client & local git updater core', () => {
  it('compares semantic versions accurately', () => {
    expect(compareSemver('0.6.0', '0.5.0')).toBe(1);
    expect(compareSemver('v1.2.3', '1.2.3')).toBe(0);
    expect(compareSemver('0.5.9', '0.6.0')).toBe(-1);
    expect(compareSemver('0.10.0', '0.9.9')).toBe(1);
  });

  it('snapshots and safely restores missing user data and sandbox drafts', () => {
    const map1 = new Map<string, string>([
      ['metodiviz.mastery.v1', '{"proof-01-length":"mastered"}'],
      ['metodiviz.notes.v1', '{"proof-01-length":"Mia nota"}'],
      ['metodiviz.savedScenes.v1', '[{"id":"1","name":"Sella","dsl":"view: 3d","view":"3d"}]'],
      ['metodiviz.sandboxDraft.v1', 'view: 2d\nplot f: y = \\sin(x)'],
      ['metodiviz.activeMode.v1', 'sandbox'],
    ]);
    const store1 = {
      getItem: (k: string) => map1.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map1.set(k, v);
      },
    };

    const snap = collectUserStorageSnapshot(store1);
    expect(Object.keys(snap).length).toBe(5);
    expect(USER_STORAGE_KEYS).toContain('metodiviz.sandboxDraft.v1');

    // Simulate wiped browser storage except one newer preference
    const map2 = new Map<string, string>([['metodiviz.theme.v1', 'light']]);
    const store2 = {
      getItem: (k: string) => map2.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map2.set(k, v);
      },
    };

    const restored = restoreUserStorageSnapshot(snap, store2);
    expect(restored).toBe(5);
    expect(map2.get('metodiviz.sandboxDraft.v1')).toContain('\\sin(x)');
    expect(map2.get('metodiviz.theme.v1')).toBe('light');
  });

  it('detects and applies updates while preserving user backup and untracked files', () => {
    const bareRemote = makeTempDir('mviz-remote-');
    const authorClone = makeTempDir('mviz-author-');
    const userClone = makeTempDir('mviz-user-');

    git(bareRemote, ['init', '--bare', '--initial-branch=main']);

    git(authorClone, ['clone', bareRemote, '.']);
    git(authorClone, ['config', 'user.email', 'test@example.com']);
    git(authorClone, ['config', 'user.name', 'Test User']);
    fs.writeFileSync(
      path.join(authorClone, 'package.json'),
      JSON.stringify({ name: 'metodiviz', version: '0.5.0' }, null, 2)
    );
    git(authorClone, ['add', '.']);
    git(authorClone, ['commit', '-m', 'chore: initial 0.5.0']);
    git(authorClone, ['push', '-u', 'origin', 'main']);

    git(userClone, ['clone', bareRemote, '.']);
    git(userClone, ['config', 'user.email', 'user@example.com']);
    git(userClone, ['config', 'user.name', 'User']);

    // Author pushes v0.6.0 update
    fs.writeFileSync(
      path.join(authorClone, 'package.json'),
      JSON.stringify({ name: 'metodiviz', version: '0.6.0' }, null, 2)
    );
    fs.writeFileSync(path.join(authorClone, 'NEW_FEATURE.txt'), 'nuova funzione');
    git(authorClone, ['add', '.']);
    git(authorClone, ['commit', '-m', 'feat: release 0.6.0']);
    git(authorClone, ['push', 'origin', 'main']);

    // User has untracked Sandbox file in project directory
    const userFile = path.join(userClone, 'mio-lavoro-sandbox.mmath');
    fs.writeFileSync(userFile, 'view: 3d\nsurface S: z = x^2 - y^2');

    const check = checkForUpdates(userClone);
    expect(check.supported).toBe(true);
    expect(check.status).toBe('update-available');
    expect(check.canAutoApply).toBe(true);
    expect(check.currentVersion).toBe('0.5.0');
    expect(check.latestVersion).toBe('0.6.0');
    expect(check.commitsBehind).toBe(1);
    expect(check.changelog).toContain('feat: release 0.6.0');

    const res = applyUpdate(userClone, {
      userBackupJson: '{"version":1,"sandboxDraft":"kept"}',
      skipInstall: true,
      skipBuild: true,
    });
    expect(res.ok).toBe(true);
    expect(res.updatedVersion).toBe('0.6.0');
    expect(fs.existsSync(path.join(userClone, 'NEW_FEATURE.txt'))).toBe(true);
    expect(fs.readFileSync(userFile, 'utf8')).toContain('x^2 - y^2');
    expect(
      fs.readFileSync(path.join(userClone, '.metodiviz-user-data', 'pre-update-backup.json'), 'utf8')
    ).toContain('kept');
  });

  it('refuses auto-apply safely when tracked files have local modifications', () => {
    const bareRemote = makeTempDir('mviz-dirty-remote-');
    const authorClone = makeTempDir('mviz-dirty-author-');
    const userClone = makeTempDir('mviz-dirty-user-');

    git(bareRemote, ['init', '--bare', '--initial-branch=main']);
    git(authorClone, ['clone', bareRemote, '.']);
    git(authorClone, ['config', 'user.email', 'test@example.com']);
    git(authorClone, ['config', 'user.name', 'Test User']);
    fs.writeFileSync(
      path.join(authorClone, 'package.json'),
      JSON.stringify({ name: 'metodiviz', version: '0.5.0' }, null, 2)
    );
    git(authorClone, ['add', '.']);
    git(authorClone, ['commit', '-m', 'chore: init']);
    git(authorClone, ['push', '-u', 'origin', 'main']);

    git(userClone, ['clone', bareRemote, '.']);

    fs.writeFileSync(
      path.join(authorClone, 'package.json'),
      JSON.stringify({ name: 'metodiviz', version: '0.6.0' }, null, 2)
    );
    git(authorClone, ['add', '.']);
    git(authorClone, ['commit', '-m', 'feat: remote update']);
    git(authorClone, ['push', 'origin', 'main']);

    // Modify tracked file locally in userClone
    fs.writeFileSync(
      path.join(userClone, 'package.json'),
      JSON.stringify({ name: 'metodiviz', version: '0.5.0-custom' }, null, 2)
    );

    const check = checkForUpdates(userClone);
    expect(check.status).toBe('dirty-worktree');
    expect(check.canAutoApply).toBe(false);
    expect(check.hasLocalTrackedChanges).toBe(true);

    const applyRes = applyUpdate(userClone, { skipInstall: true, skipBuild: true });
    expect(applyRes.ok).toBe(false);
    expect(fs.readFileSync(path.join(userClone, 'package.json'), 'utf8')).toContain('0.5.0-custom');
  });
});
