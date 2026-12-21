import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { checkEnvironment } from './gates/versions.mjs';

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

function run(command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit', cwd: process.cwd() });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} 失败，退出码 ${result.status}`);
  }
}

const versionIssues = checkEnvironment(process.cwd());
if (versionIssues.length > 0) {
  for (const issue of versionIssues) {
    process.stderr.write(`VERSION_DRIFT ${issue.rule} ${issue.detail}\n`);
  }
  throw new Error('版本口径不一致：先对齐 .nvmrc / engines / CI，再执行 pnpm bootstrap');
}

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
