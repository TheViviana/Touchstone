import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkIndexRegistration, collectMarkdown } from './docs.mjs';

const REVIEWS = [
  'docs/reviews/2026-12-24-audit.md',
  'docs/reviews/2026-12-26-rag-accuracy-review.md',
  'docs/reviews/2026-12-27-p1-4b-rerank-runtime-spike.md',
];

const FULL_INDEX = REVIEWS.map((f) => `[${f.split('/').pop()}](./${f})`).join('\n');

test('reviews 全部登记时无违规', () => {
  assert.deepEqual(checkIndexRegistration(FULL_INDEX, REVIEWS), []);
});

test('漏登某篇评审时报 DOC_NOT_INDEXED', () => {
  const partial = REVIEWS.slice(0, 2)
    .map((f) => f.split('/').pop())
    .join('\n');
  assert.deepEqual(checkIndexRegistration(partial, REVIEWS), [
    { path: 'docs/reviews/2026-12-27-p1-4b-rerank-runtime-spike.md' },
  ]);
});

test('00-INDEX 缺失或为空时全部评审报违规', () => {
  assert.equal(checkIndexRegistration('', REVIEWS).length, 3);
  assert.equal(checkIndexRegistration(null, REVIEWS).length, 3);
});

test('reviews 目录无文件时放行', () => {
  assert.deepEqual(checkIndexRegistration(FULL_INDEX, []), []);
});

test('collectMarkdown 跳过 gitignored 的本机样本目录 .touchstone-bench', () => {
  const root = mkdtempSync(join(tmpdir(), 'touchstone-docs-'));
  try {
    mkdirSync(join(root, 'docs'), { recursive: true });
    mkdirSync(join(root, '.touchstone-bench', 'holdout'), { recursive: true });
    writeFileSync(join(root, 'docs', 'ok.md'), '# ok\n');
    writeFileSync(join(root, '.touchstone-bench', 'holdout', 'bad.md'), '[x](missing.md)\n');
    const files = collectMarkdown(root).map((file) => file.slice(root.length + 1));
    assert.deepEqual(files, [join('docs', 'ok.md')]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
