import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const HOOKS_PATH = '.githooks';

function main() {
  const root = process.cwd();
  if (!existsSync(join(root, '.git'))) {
    process.stdout.write('install-hooks: 跳过（当前目录不是 git 检出）\n');
    return 0;
  }
  if (!existsSync(join(root, HOOKS_PATH, 'pre-commit'))) {
    process.stderr.write(`install-hooks: 缺少 ${HOOKS_PATH}/pre-commit\n`);
    return 1;
  }
  const result = spawnSync('git', ['config', 'core.hooksPath', HOOKS_PATH], {
    cwd: root,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    process.stderr.write(`install-hooks: git config 失败 ${result.stderr}\n`);
    return 1;
  }
  process.stdout.write(`install-hooks: core.hooksPath = ${HOOKS_PATH}\n`);
  return 0;
}

process.exit(main());
