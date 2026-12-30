import { spawnSync } from 'node:child_process';

/**
 * 本地与 CI 共用的门禁顺序（单一来源）：
 * - `pnpm check`：全量，含 Rust 检查；
 * - `pnpm check:full`（`node scripts/check.mjs --coverage`）：在本地补跑覆盖率与棘轮，等价 CI quality 的 Web 部分；
 * - `node scripts/check.mjs --ci`：CI quality job 使用，额外跑覆盖率与棘轮，不含 Rust（由独立 rust job 负责）；
 * - `node scripts/check.mjs --rust-only`：只跑 Rust 检查；
 * - `node scripts/check.mjs --probe`（或 `pnpm check:full`）：追加真实二进制启动探针（需先构建 debug 二进制）。
 */
const args = new Set(process.argv.slice(2));
const ci = args.has('--ci');
const rustOnly = args.has('--rust-only');
// 覆盖率默认只在 CI 跑（本地全量会慢一倍）；给了 --coverage 就在本地补齐，避免"本地全绿、CI 红在覆盖率"。
const coverage = ci || args.has('--coverage');
// 真实二进制启动探针会开窗且要求已构建二进制，默认不进 check；--probe 或 check:full 才带上。
const probe = args.has('--probe');

const rustStep = ['check:rust', ['pnpm', 'check:rust']];

const webSteps = [
  ['format:check', ['pnpm', 'format:check']],
  ['lint', ['pnpm', 'lint']],
  ['typecheck', ['pnpm', 'typecheck']],
  ['gate:versions', ['pnpm', 'gate:versions']],
  ['gate:deps', ['pnpm', 'gate:deps']],
  ['gate:file-size', ['pnpm', 'gate:file-size']],
  ['gate:docs', ['pnpm', 'gate:docs']],
  ['gate:paths', ['pnpm', 'gate:paths']],
  ['gate:license', ['pnpm', 'gate:license']],
  ['gate:adr', ['pnpm', 'gate:adr']],
  ['gate:changelog', ['pnpm', 'gate:changelog']],
  ['gate:flaky', ['pnpm', 'gate:flaky']],
  ['gate:ipc', ['pnpm', 'gate:ipc']],
  ['gate:i18n', ['pnpm', 'gate:i18n']],
  ['gate:reg', ['pnpm', 'gate:reg']],
  ['test:gates', ['pnpm', 'test:gates']],
  ...(coverage
    ? [
        ['test:coverage', ['pnpm', 'test:coverage']],
        ['gate:coverage-delta', ['pnpm', 'gate:coverage-delta']],
      ]
    : [['test:unit', ['pnpm', 'test:unit']]]),
  ['gate:test-count', ['pnpm', 'gate:test-count']],
  ['test:import', ['pnpm', 'test:import']],
  ['test:contract', ['pnpm', 'test:contract']],
  ['test:rag-regression', ['pnpm', 'test:rag-regression']],
  ['test:answer-eval:en', ['pnpm', 'test:answer-eval:en']],
  ['build', ['pnpm', 'build']],
  ['gate:bundle-size', ['pnpm', 'gate:bundle-size']],
  ['gate:baseline', ['pnpm', 'gate:baseline']],
  ...(probe ? [['probe:launch', ['pnpm', 'probe:launch']]] : []),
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
if (!coverage) {
  process.stdout.write(
    '[check] 注意：本次未跑覆盖率与棘轮（CI quality 会跑）。需要本地等价校验时用 pnpm check:full。\n',
  );
}
