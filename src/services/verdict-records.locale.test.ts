import { afterEach, expect, test, vi } from 'vitest';
import { createBrowserKeyValueStore } from '../adapters/browser/key-value';
import { createVerdictRecords } from './verdict-records';

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

test('save 可选 locale：新历史摘要按 locale 生成，已落盘旧摘要不改写', async () => {
  const records = createVerdictRecords(createBrowserKeyValueStore());
  await records.ready();
  await records.flush();
  const zh = await records.save({
    noteId: 'n-zh',
    verdict: 'open',
    reason: '待补',
    evidence: [],
    updatedAt: '2026-12-30T00:00:00.000Z',
  });
  expect(zh.history[0]?.summary).toBe('创建记录：判定「待验证」，带理由');

  const en = await records.save(
    {
      noteId: 'n-en',
      verdict: 'supported',
      reason: 'ok',
      evidence: ['第 1 页'],
      updatedAt: '2026-12-30T00:00:00.000Z',
    },
    'en',
  );
  expect(en.history[0]?.summary).toBe(
    'Record created: verdict "Supported", with reason, 1 evidence item',
  );

  const next = await records.save(
    {
      noteId: 'n-en',
      verdict: 'refuted',
      reason: 'ok',
      evidence: ['第 1 页'],
      updatedAt: '2026-12-30T01:00:00.000Z',
    },
    'en',
  );
  expect(next.history.map((item) => item.summary)).toEqual([
    'Record created: verdict "Supported", with reason, 1 evidence item',
    'verdict "Supported" → "Refuted"',
  ]);

  const annotated = await records.saveAnnotation(
    'n-en',
    { quote: 'x', verdict: 'open' },
    undefined,
    'en',
  );
  expect(annotated.history.at(-1)?.summary).toBe('added 1 sentence annotation');
});
