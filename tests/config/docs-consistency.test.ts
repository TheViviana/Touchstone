import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const ROOT = process.cwd();

test('ADR 索引覆盖 docs/adr 下全部决策文件', () => {
  const dir = join(ROOT, 'docs/adr');
  const files = readdirSync(dir).filter((name) => name.endsWith('.md') && name !== 'README.md');
  const index = readFileSync(join(dir, 'README.md'), 'utf8');
  const missing = files.filter((name) => !index.includes(`./${name}`));
  expect(missing).toEqual([]);
});

test('Prompt 第七节 E2E 基线条数与 e2e/*.spec.ts 声明数一致', () => {
  const specs = readdirSync(join(ROOT, 'e2e'))
    .filter((name) => name.endsWith('.spec.ts'))
    .map((name) => readFileSync(join(ROOT, 'e2e', name), 'utf8'));
  const declared = specs
    .flatMap((text) => text.split('\n'))
    .filter((line) => line.trim().match(new RegExp('^test\\s*\\('))).length;
  const prompt = readFileSync(join(ROOT, 'Prompt.md'), 'utf8');
  const row = prompt.split('\n').find((line) => line.match(/^\|\s*E2E\s*\|/));
  expect(row).toBeDefined();
  const match = /(\d+)\s+passed/.exec(row ?? '');
  expect(match?.[1]).toBe(String(declared));
});

test('产品级回归表登记了每个 e2e 规格文件', () => {
  const doc = readFileSync(join(ROOT, 'docs/08-RAG-REGRESSION.md'), 'utf8');
  const specs = readdirSync(join(ROOT, 'e2e')).filter((name) => name.endsWith('.spec.ts'));
  const missing = specs.filter((name) => !doc.includes(`e2e/${name}`));
  expect(missing).toEqual([]);
});

test('里程碑状态清单：M4 在 Plan / README / Implement / FAQ / 用户手册口径一致（已验收）', () => {
  const files = ['Plan.md', 'README.md', 'Implement.md', 'docs/05-FAQ.md', 'docs/04-USER-GUIDE.md'];
  const stale = files.filter((file) => {
    const lines = readFileSync(join(ROOT, file), 'utf8')
      .split('\n')
      .filter((line) => !/^\|\s*20\d\d-\d\d-\d\d/.test(line));
    const accepted = lines.some(
      (line) => line.includes('M4') && (line.includes('已验收') || line.includes('可用')),
    );
    const outdated = lines.some((line) => /M4[^\n]{0,40}(进行中|部分可用|尚未开放)/.test(line));
    return !accepted || outdated;
  });
  expect(stale).toEqual([]);
});

test('里程碑状态清单：M5 在 Plan / README / Implement / FAQ / 用户手册口径一致（已验收）', () => {
  const files = ['Plan.md', 'README.md', 'Implement.md', 'docs/05-FAQ.md', 'docs/04-USER-GUIDE.md'];
  const stale = files.filter((file) => {
    const lines = readFileSync(join(ROOT, file), 'utf8')
      .split('\n')
      .filter((line) => !/^\|\s*20\d\d-\d\d-\d\d/.test(line));
    const accepted = lines.some(
      (line) => line.includes('M5') && (line.includes('已验收') || line.includes('可用')),
    );
    const outdated = lines.some((line) =>
      /M5[^\n]{0,40}(进行中|部分可用|尚未开放|未开工|等待明确指令)/.test(line),
    );
    return !accepted || outdated;
  });
  expect(stale).toEqual([]);
});
