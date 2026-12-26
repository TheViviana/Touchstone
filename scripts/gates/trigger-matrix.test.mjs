import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CI_JOBS,
  commandsFor,
  formatDispatch,
  formatReport,
  requiredJobs,
} from '../trigger-matrix.mjs';

test('内核与服务改动触发单测与覆盖率棘轮', () => {
  const result = commandsFor(['src/services/publish-verifier.ts']);
  assert.ok(result.commands.includes('pnpm test:unit'));
  assert.ok(result.commands.includes('pnpm test:coverage'));
  assert.ok(result.commands.includes('pnpm gate:coverage-delta'));
  assert.ok(result.rules.includes('发布与撤回'));
});

test('RAG 适配器与假服务触发单测、契约与回归结构检查', () => {
  const result = commandsFor(['scripts/fake-services/rag.mjs']);
  assert.deepEqual(result.commands, [
    'pnpm test:unit',
    'pnpm test:contract',
    'pnpm test:rag-regression',
  ]);
});

test('LLM 适配器、装配测试与 AGENTS 不再落入规则盲区', () => {
  const llm = commandsFor(['src/adapters/llm/omlx.ts']);
  assert.deepEqual(llm.rules, ['LLM 适配器']);
  assert.deepEqual(llm.commands, ['pnpm test:unit', 'pnpm test:contract']);

  const wiring = commandsFor([
    'tests/wiring/publish-wiring.test.ts',
    'tests/property/invariants.test.ts',
    'tests/config/docs-consistency.test.ts',
  ]);
  assert.deepEqual(wiring.rules, ['测试与装配']);
  assert.deepEqual(wiring.commands, ['pnpm test:unit']);

  const docs = commandsFor(['AGENTS.md']);
  assert.deepEqual(docs.rules, ['文档与规格']);
  assert.deepEqual(docs.commands, ['pnpm check']);
});

test('多文件命中合并去重且保持顺序', () => {
  const result = commandsFor(['src/ui/App.tsx', 'src/ui/App.test.tsx', 'src/theme/index.ts']);
  assert.deepEqual(result.commands, ['pnpm test:unit', 'pnpm test:e2e']);
  assert.deepEqual(result.rules, ['界面与样式']);
});

test('无改动时输出明确提示', () => {
  assert.match(formatReport([], commandsFor([])), /无需重跑/);
  const report = formatReport(['README.md'], commandsFor(['README.md']));
  assert.match(report, /命中规则：文档与规格/);
  assert.match(report, /pnpm check/);
});

test('CI 强制分派：按规则映射 job，未知文件回退全量', () => {
  assert.deepEqual(requiredJobs(['src/ui/App.tsx']).jobs, ['quality', 'e2e']);
  assert.deepEqual(requiredJobs(['src/adapters/tauri/fs.ts']).jobs, [
    'quality',
    'rust',
    'e2e',
    'e2e-desktop',
  ]);
  assert.deepEqual(requiredJobs(['src-tauri/src/jobs.rs']).jobs, ['rust', 'e2e-desktop']);
  assert.deepEqual(requiredJobs(['src/services/publish-pipeline.ts']).jobs, ['quality', 'e2e']);
  assert.deepEqual(requiredJobs(['README.md']).jobs, ['quality', 'rust']);
  assert.deepEqual(requiredJobs(['src/compose.ts']).jobs, ['quality', 'e2e']);
  assert.deepEqual(requiredJobs(['package.json']).jobs, CI_JOBS);
  assert.equal(requiredJobs(['package.json']).fallback, 'unmatched');
  assert.deepEqual(requiredJobs(['.github/workflows/ci.yml']).jobs, CI_JOBS);
  assert.deepEqual(requiredJobs([]).jobs, []);
  assert.equal(
    formatDispatch(['quality', 'e2e']),
    'quality=true\nrust=false\ne2e=true\ne2e-desktop=false\n',
  );
  assert.equal(formatDispatch(CI_JOBS), 'quality=true\nrust=true\ne2e=true\ne2e-desktop=true\n');
});

test('桌面端 E2E 脚本与 Rust/Tauri 适配器改动命中 e2e-desktop 分派', () => {
  const byScript = commandsFor(['scripts/e2e-desktop/run.mjs']);
  assert.deepEqual(byScript.rules, ['桌面端 E2E']);
  assert.deepEqual(byScript.commands, ['pnpm test:e2e:desktop']);
  assert.deepEqual(requiredJobs(['scripts/e2e-desktop/run.mjs']).jobs, ['e2e-desktop']);
  assert.deepEqual(requiredJobs(['scripts/e2e-desktop/webdriver.mjs']).jobs, ['e2e-desktop']);
  assert.ok(requiredJobs(['src-tauri/src/tmp_cleanup.rs']).jobs.includes('e2e-desktop'));
  assert.ok(requiredJobs(['src/adapters/tauri/fs.ts']).jobs.includes('e2e-desktop'));
  assert.equal(requiredJobs(['src/ui/App.tsx']).jobs.includes('e2e-desktop'), false);
  assert.equal(
    formatDispatch(['e2e-desktop']),
    'quality=false\nrust=false\ne2e=false\ne2e-desktop=true\n',
  );
});
