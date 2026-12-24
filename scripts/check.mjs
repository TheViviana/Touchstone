import { spawnSync } from 'node:child_process';

/**
 * 本地与 CI 共用的门禁顺序（单一来源）：
 * - `pnpm check`：全量，含 Rust 检查；
 * - `node scripts/check.mjs --ci`：CI quality job 使用，额外跑覆盖率与棘轮，不含 Rust（由独立 rust job 负责）；
 * - `node scripts/check.mjs --rust-only`：只跑 Rust 检查。
 */
const args = new Set(process.argv.slice(2));
const ci = args.has('--ci');
const rustOnly = args.has('--rust-only');

const rustStep = ['check:rust', ['pnpm', 'check:rust']];

const webSteps = [
  ['format:check', ['pnpm', 'format:check']],
  ['lint', ['pnpm', 'lint']],
  ['typecheck', ['pnpm', 'typecheck']],
  ['gate:versions', ['pnpm', 'gate:versions']],
  ['gate:deps', ['pnpm', 'gate:deps']],
  ['gate:file-size', ['pnpm', 'gate:file-size']],
  ['gate:docs', ['pnpm', 'gate:docs']],
  ['gate:license', ['pnpm', 'gate:license']],
  ['gate:adr', ['pnpm', 'gate:adr']],
  ['gate:changelog', ['pnpm', 'gate:changelog']],
  ['gate:flaky', ['pnpm', 'gate:flaky']],
  ['gate:ipc', ['pnpm', 'gate:ipc']],
  ['gate:reg', ['pnpm', 'gate:reg']],
  ['test:gates', ['pnpm', 'test:gates']],
  ...(ci
    ? [
        ['test:coverage', ['pnpm', 'test:coverage']],
        ['gate:coverage-delta', ['pnpm', 'gate:coverage-delta']],
      ]
    : [['test:unit', ['pnpm', 'test:unit']]]),
  ['gate:test-count', ['pnpm', 'gate:test-count']],
  ['test:import', ['pnpm', 'test:import']],
  ['test:contract', ['pnpm', 'test:contract']],
  ['test:rag-regression', ['pnpm', 'test:rag-regression']],
  ['build', ['pnpm', 'build']],
  ['gate:bundle-size', ['pnpm', 'gate:bundle-size']],
  ['gate:baseline', ['pnpm', 'gate:baseline']],
  ['release:check', ['pnpm', 'release:check']],
];

// CI quality job 没有安装 Tauri 的 Linux 系统依赖，Rust 检查交给独立 rust job；本地 `pnpm check` 仍含 Rust。
const steps = rustOnly ? [rustStep] : ci ? webSteps : [...webSteps, rustStep];

for (const [name, [command, ...commandArgs]] of steps) {
  process.stdout.write(`\n[check] ${name}\n`);
  const result = spawnSync(command, commandArgs, { stdio: 'inherit', cwd: process.cwd() });
  if (result.status !== 0) {
    process.stderr.write(`\n[check] ${name} failed with exit code ${result.status}\n`);
    process.exit(result.status ?? 1);
  }
}

process.stdout.write('\n[check] all steps passed\n');
