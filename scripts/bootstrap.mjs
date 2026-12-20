import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const MIN_NODE = [22, 18, 0];

const LAYOUT = [
  'inbox/originals',
  'inbox/imports',
  'staging',
  'library',
  'projects',
  'prompts',
  'attachments',
  'translations',
  '.touchstone/coverage',
  '.touchstone/publish-log',
  '.touchstone/jobs',
  '.touchstone/trash',
  '.touchstone/locks',
  '.touchstone/cache/translation',
];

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

const workspace =
  process.env.TOUCHSTONE_WORKSPACE ?? join(homedir(), 'Documents', 'Touchstone Vault');
for (const relative of LAYOUT) {
  mkdirSync(join(workspace, relative), { recursive: true });
}
process.stdout.write(`workspace: ${workspace}\n`);
process.stdout.write('bootstrap: ok\n');
