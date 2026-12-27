#!/usr/bin/env node
/**
 * 手动回滚脚本（T3 · D4，ADR 0075）：用 `<appData>/rollback/` 里的上一版 `.app`
 * 替换当前 `.app` 并用 macOS `open` 打开旧版本。
 * 与应用内 `updater_rollback` 命令同一策略；`--dry-run` 只校验并打印计划，不改动磁盘。
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BACKUP_NAME = /^Touchstone-([A-Za-z0-9._-]+)\.app$/;

export function findRollbackBackups(rollbackDir) {
  if (!existsSync(rollbackDir)) return [];
  return readdirSync(rollbackDir)
    .map((name) => {
      const match = BACKUP_NAME.exec(name);
      if (!match) return null;
      const path = join(rollbackDir, name);
      try {
        if (!statSync(path).isDirectory()) return null;
      } catch {
        return null;
      }
      return { version: match[1], path };
    })
    .filter(Boolean)
    .sort((left, right) =>
      left.version < right.version ? 1 : left.version > right.version ? -1 : 0,
    );
}

export function planRollback({ app, backup }) {
  const resolvedApp = resolve(String(app ?? ''));
  const resolvedBackup = resolve(String(backup ?? ''));
  if (!resolvedApp.endsWith('.app')) throw new Error(`--app 必须是 .app 应用包：${resolvedApp}`);
  if (!resolvedBackup.endsWith('.app')) {
    throw new Error(`--backup 必须是 .app 应用包：${resolvedBackup}`);
  }
  if (resolvedApp === resolvedBackup) throw new Error('--app 与 --backup 不能是同一个应用包');
  if (resolvedBackup.startsWith(`${resolvedApp}/`)) {
    throw new Error('--backup 不能位于 --app 内部');
  }
  if (!existsSync(resolvedApp) || !statSync(resolvedApp).isDirectory()) {
    throw new Error(`当前应用包不存在：${basename(resolvedApp)}`);
  }
  if (!existsSync(resolvedBackup) || !statSync(resolvedBackup).isDirectory()) {
    throw new Error(`回滚备份不存在：${basename(resolvedBackup)}`);
  }
  const parent = dirname(resolvedApp);
  const match = BACKUP_NAME.exec(basename(resolvedBackup));
  return {
    app: resolvedApp,
    backup: resolvedBackup,
    parent,
    version: match ? match[1] : null,
    staging: join(parent, '.Touchstone-rollback-tmp.app'),
    previous: join(parent, '.Touchstone-rollback-old.app'),
  };
}

export function rollbackApp({ app, backup, dryRun = false, launch = true }) {
  const plan = planRollback({ app, backup });
  if (dryRun) return { ...plan, dryRun: true, launched: false };
  rmSync(plan.staging, { recursive: true, force: true });
  rmSync(plan.previous, { recursive: true, force: true });
  cpSync(plan.backup, plan.staging, { recursive: true });
  try {
    renameSync(plan.app, plan.previous);
  } catch (error) {
    rmSync(plan.staging, { recursive: true, force: true });
    throw new Error(
      `无法移开当前应用包（可能没有写权限）：${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  try {
    renameSync(plan.staging, plan.app);
  } catch (error) {
    renameSync(plan.previous, plan.app);
    rmSync(plan.staging, { recursive: true, force: true });
    throw new Error(
      `无法替换为上一版本：${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  rmSync(plan.previous, { recursive: true, force: true });
  let launched = false;
  if (launch) {
    const opened = spawnSync('open', [plan.app], { encoding: 'utf8' });
    if (opened.error || opened.status !== 0) {
      throw new Error(
        `已替换应用包但打开旧版本失败：${opened.error ? opened.error.message : String(opened.stderr ?? '').trim()}`,
      );
    }
    launched = true;
  }
  return { ...plan, dryRun: false, launched };
}

export function parseRollbackArgs(argv, cwd = process.cwd()) {
  const options = { app: null, backup: null, dryRun: false, launch: true };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--no-open') {
      options.launch = false;
    } else if (arg === '--app' || arg === '--backup' || arg === '--backup-dir') {
      const value = argv[index + 1];
      if (!value) throw new Error(`${arg} 需要路径参数`);
      index += 1;
      if (arg === '--backup-dir') {
        const backups = findRollbackBackups(resolve(cwd, value));
        if (backups.length === 0) throw new Error(`回滚目录中没有 Touchstone-*.app 备份：${value}`);
        options.backup = backups[0].path;
      } else {
        options[arg === '--app' ? 'app' : 'backup'] = resolve(cwd, value);
      }
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  if (!options.app) throw new Error('缺少 --app <当前 Touchstone.app>');
  if (!options.backup)
    throw new Error('缺少 --backup <上一版 .app> 或 --backup-dir <appData/rollback>');
  return options;
}

function printPlan(result) {
  const lines = [];
  if (result.dryRun) {
    lines.push(`[dry-run] 将用 ${basename(result.backup)} 替换 ${basename(result.app)}`);
    if (result.version) lines.push(`[dry-run] 回滚目标版本：${result.version}`);
    lines.push('[dry-run] 未修改任何文件、未启动应用');
  } else {
    lines.push(`已回滚 ${basename(result.app)} 到 ${result.version ?? basename(result.backup)}`);
    lines.push(result.launched ? '已通过 open 启动旧版本' : '按 --no-open 未启动旧版本');
  }
  return `${lines.join('\n')}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  try {
    const options = parseRollbackArgs(process.argv.slice(2));
    const result = rollbackApp(options);
    process.stdout.write(printPlan(result));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}
