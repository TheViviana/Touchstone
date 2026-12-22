import { spawnSync } from 'node:child_process';

const steps = [
  ['format:check', ['pnpm', 'format:check']],
  ['lint', ['pnpm', 'lint']],
  ['typecheck', ['pnpm', 'typecheck']],
  ['gate:versions', ['pnpm', 'gate:versions']],
  ['gate:deps', ['pnpm', 'gate:deps']],
  ['gate:file-size', ['pnpm', 'gate:file-size']],
  ['gate:docs', ['pnpm', 'gate:docs']],
  ['gate:license', ['pnpm', 'gate:license']],
  ['test:gates', ['pnpm', 'test:gates']],
  ['test:unit', ['pnpm', 'test:unit']],
  ['gate:test-count', ['pnpm', 'gate:test-count']],
  ['test:import', ['pnpm', 'test:import']],
  ['test:contract', ['pnpm', 'test:contract']],
  ['test:rag-regression', ['pnpm', 'test:rag-regression']],
  ['build', ['pnpm', 'build']],
  ['gate:bundle-size', ['pnpm', 'gate:bundle-size']],
  ['gate:baseline', ['pnpm', 'gate:baseline']],
  ['release:check', ['pnpm', 'release:check']],
  ['check:rust', ['pnpm', 'check:rust']],
];

for (const [name, [command, ...args]] of steps) {
  process.stdout.write(`\n[check] ${name}\n`);
  const result = spawnSync(command, args, { stdio: 'inherit', cwd: process.cwd() });
  if (result.status !== 0) {
    process.stderr.write(`\n[check] ${name} failed with exit code ${result.status}\n`);
    process.exit(result.status ?? 1);
  }
}

process.stdout.write('\n[check] all steps passed\n');
