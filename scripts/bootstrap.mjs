import { spawnSync } from 'node:child_process';

const MIN_NODE = [22, 18, 0];

function parseVersion(text) {
  return text
    .replace(/^v/, '')
    .split('.')
    .map((part) => Number.parseInt(part, 10));
}

function assertVersion(label, actual, minimum) {
  for (let i = 0; i < minimum.length; i += 1) {
    if ((actual[i] ?? 0) > minimum[i]) return;
    if ((actual[i] ?? 0) < minimum[i]) {
      throw new Error(`${label} 版本过低：${actual.join('.')} < ${minimum.join('.')}`);
    }
  }
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit', cwd: process.cwd() });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} 失败，退出码 ${result.status}`);
  }
}

assertVersion('Node', parseVersion(process.versions.node), MIN_NODE);

const pnpmVersion = spawnSync('pnpm', ['--version'], { encoding: 'utf8' });
if (pnpmVersion.status !== 0) throw new Error('未找到 pnpm');
process.stdout.write(`Node ${process.versions.node} / pnpm ${pnpmVersion.stdout.trim()}\n`);

run('pnpm', ['install']);
run('pnpm', ['gate:docs']);
process.stdout.write('bootstrap: ok\n');
