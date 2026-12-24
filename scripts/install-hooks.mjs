import { spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const HOOKS_PATH = '.githooks';

function main() {
  const root = process.cwd();
  if (!existsSync(join(root, '.git'))) {
    process.stdout.write('install-hooks: 跳过（当前目录不是 git 检出）\n');
    return 0;
  }
  for (const hook of ['pre-commit', 'commit-msg']) {
    const path = join(root, HOOKS_PATH, hook);
    if (!existsSync(path)) {
      process.stderr.write(`install-hooks: 缺少 ${HOOKS_PATH}/${hook}\n`);
      return 1;
    }
    if ((statSync(path).mode & 0o111) === 0) {
      process.stderr.write(
        `install-hooks: ${HOOKS_PATH}/${hook} 不可执行，请运行 chmod +x ${HOOKS_PATH}/${hook}\n`,
      );
      return 1;
    }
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
