import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const gold = JSON.parse(
  readFileSync(join(process.cwd(), 'tests/fixtures/rag2/gold_set_v3.json'), 'utf8'),
);

test('60 题回归集结构完整，语料锁与题量一致', () => {
  assert.equal(gold.items.length, 60);
  assert.deepEqual(gold.meta.counts, { fact: 30, multi: 12, bait: 8, refuse: 10 });
  const lock = JSON.parse(
    readFileSync(join(process.cwd(), 'tests/fixtures/rag2/corpus.lock.json'), 'utf8'),
  );
  assert.equal(lock.docs, gold.meta.corpus.docs);
  assert.ok(lock.files.every((file) => /^[0-9a-f]{16}$/.test(file.sha256)));
});

test('每题都有 id、类型与问题；可检索题必须有期望文档', () => {
  for (const item of gold.items) {
    assert.equal(typeof item.id, 'string');
    assert.equal(typeof item.type, 'string');
    assert.equal(typeof item.q, 'string');
    if (item.type === 'fact' || item.type === 'multi') {
      assert.ok(Array.isArray(item.doc) && item.doc.length > 0, `${item.id} 缺少期望文档`);
      assert.ok(
        Array.isArray(item.answer_keys) && item.answer_keys.length > 0,
        `${item.id} 缺少答案键`,
      );
    }
    if (item.type === 'bait') {
      assert.ok(
        Array.isArray(item.answer_keys) && item.answer_keys.length > 0,
        `${item.id} 缺少答案键`,
      );
    }
  }
});

test('题目 id 唯一', () => {
  const ids = gold.items.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
});
