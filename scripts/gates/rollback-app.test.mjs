import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  findRollbackBackups,
  parseRollbackArgs,
  planRollback,
  rollbackApp,
} from '../rollback-app.mjs';

function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'touchstone-rollback-script-'));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function makeApp(path, marker) {
  mkdirSync(join(path, 'Contents/MacOS'), { recursive: true });
  writeFileSync(join(path, 'Contents/MacOS/touchstone'), marker);
  writeFileSync(join(path, 'Contents/Info.plist'), marker);
}

test('rollback 脚本：dry-run 只打印计划不改磁盘，真实执行替换为旧版且保留备份', () => {
  withTempDir((dir) => {
    const apps = join(dir, 'Apps');
    const app = join(apps, 'Touchstone.app');
    const backupDir = join(dir, 'appdata/rollback');
    const backup = join(backupDir, 'Touchstone-0.4.0.app');
    makeApp(app, 'new-0.5.0');
    makeApp(backup, 'old-0.4.0');

    const dry = spawnSync(
      process.execPath,
      ['scripts/rollback-app.mjs', '--app', app, '--backup-dir', backupDir, '--dry-run'],
      { cwd: new URL('../..', import.meta.url).pathname, encoding: 'utf8' },
    );
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /\[dry-run\]/);
    assert.match(dry.stdout, /0\.4\.0/);
    assert.equal(readFileSync(join(app, 'Contents/Info.plist'), 'utf8'), 'new-0.5.0');
    assert.equal(readFileSync(join(backup, 'Contents/Info.plist'), 'utf8'), 'old-0.4.0');

    const result = rollbackApp({
      app,
      backup: join(backupDir, 'Touchstone-0.4.0.app'),
      launch: false,
    });
    assert.equal(result.version, '0.4.0');
    assert.equal(result.launched, false);
    assert.equal(readFileSync(join(app, 'Contents/Info.plist'), 'utf8'), 'old-0.4.0');
    assert.equal(readFileSync(join(backup, 'Contents/Info.plist'), 'utf8'), 'old-0.4.0');
    assert.equal(existsSync(join(apps, '.Touchstone-rollback-tmp.app')), false);
    assert.equal(existsSync(join(apps, '.Touchstone-rollback-old.app')), false);
  });
});

test('rollback 脚本：参数与目录校验给出明确错误', () => {
  assert.deepEqual(findRollbackBackups('/no/such/dir'), []);
  withTempDir((dir) => {
    const backupDir = join(dir, 'rollback');
    mkdirSync(backupDir, { recursive: true });
    makeApp(join(backupDir, 'Touchstone-0.4.0.app'), 'old');
    makeApp(join(backupDir, 'Touchstone-0.4.1.app'), 'newer');
    writeFileSync(join(backupDir, 'Touchstone-0.4.2.app'), 'not a dir');
    const backups = findRollbackBackups(backupDir);
    assert.deepEqual(
      backups.map((item) => item.version),
      ['0.4.1', '0.4.0'],
    );

    assert.throws(() => planRollback({ app: 'relative', backup: '/x.app' }), /\.app/);
    assert.throws(
      () => planRollback({ app: join(dir, 'Touchstone.app'), backup: '/x.dmg' }),
      /\.app/,
    );
    makeApp(join(dir, 'Touchstone.app'), 'cur');
    assert.throws(
      () => planRollback({ app: join(dir, 'Touchstone.app'), backup: join(dir, 'Touchstone.app') }),
      /同一个/,
    );
    assert.throws(
      () =>
        planRollback({
          app: join(dir, 'Touchstone.app'),
          backup: join(dir, 'Touchstone.app', 'nested.app'),
        }),
      /内部/,
    );
    assert.throws(
      () =>
        planRollback({
          app: join(dir, 'Missing.app'),
          backup: join(backupDir, 'Touchstone-0.4.0.app'),
        }),
      /当前应用包不存在/,
    );
    assert.throws(
      () => planRollback({ app: join(dir, 'Touchstone.app'), backup: join(dir, 'none.app') }),
      /回滚备份不存在/,
    );

    assert.throws(() => parseRollbackArgs([]), /缺少 --app/);
    assert.throws(() => parseRollbackArgs(['--app', join(dir, 'Touchstone.app')]), /缺少 --backup/);
    assert.throws(() => parseRollbackArgs(['--bogus']), /未知参数/);
    assert.throws(() => parseRollbackArgs(['--app']), /需要路径参数/);
    assert.throws(
      () =>
        parseRollbackArgs([
          '--app',
          join(dir, 'Touchstone.app'),
          '--backup-dir',
          join(dir, 'empty'),
        ]),
      /没有 Touchstone-\*\.app/,
    );
    const parsed = parseRollbackArgs([
      '--app',
      join(dir, 'Touchstone.app'),
      '--backup-dir',
      backupDir,
      '--no-open',
    ]);
    assert.equal(parsed.launch, false);
    assert.equal(parsed.backup, backups[0].path);
  });
});

test('rollback 脚本 CLI：替换失败时回滚原包（写权限受限场景）与错误路径退出非零', () => {
  withTempDir((dir) => {
    const app = join(dir, 'Apps/Touchstone.app');
    const backup = join(dir, 'rollback/Touchstone-0.4.0.app');
    makeApp(app, 'new');
    makeApp(backup, 'old');
    const bad = spawnSync(
      process.execPath,
      ['scripts/rollback-app.mjs', '--app', app, '--backup', join(dir, 'missing.app'), '--no-open'],
      { cwd: new URL('../..', import.meta.url).pathname, encoding: 'utf8' },
    );
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr, /回滚备份不存在/);
    const unknown = spawnSync(process.execPath, ['scripts/rollback-app.mjs', '--nope'], {
      cwd: new URL('../..', import.meta.url).pathname,
      encoding: 'utf8',
    });
    assert.notEqual(unknown.status, 0);
    assert.match(unknown.stderr, /未知参数/);
    const ok = spawnSync(
      process.execPath,
      ['scripts/rollback-app.mjs', '--app', app, '--backup', backup, '--no-open'],
      { cwd: new URL('../..', import.meta.url).pathname, encoding: 'utf8' },
    );
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /已回滚/);
    assert.match(ok.stdout, /按 --no-open 未启动旧版本/);
    assert.equal(readFileSync(join(app, 'Contents/Info.plist'), 'utf8'), 'old');
  });
});
