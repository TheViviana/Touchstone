import { expect, test } from 'vitest';
import {
  HISTORY_MAX,
  appendVerdictHistory,
  sanitizeVerdictHistory,
  summarizeVerdictChange,
} from './verdict-history';
import type { VerdictSnapshot } from './verdict-history';

const snap = (overrides: Partial<VerdictSnapshot> = {}): VerdictSnapshot => ({
  verdict: 'open',
  reason: '',
  evidence: [],
  annotationCount: 0,
  ...overrides,
});

test('生成变化摘要：创建、判定/理由/证据/标注变化分别可读，无变化为更新记录', () => {
  expect(shuffleCreate()).toBe('创建记录：判定「待验证」，带理由，证据 1 条，句级标注 1 处');
  expect(
    summarizeVerdictChange(
      snap({ verdict: 'open', reason: '待核', evidence: [{ kind: 'manual', text: '旧' }] }),
      snap({
        verdict: 'supported',
        reason: '',
        evidence: [
          { kind: 'manual', text: '旧' },
          { kind: 'page', text: '第 1 页', locator: '1' },
        ],
        annotationCount: 2,
      }),
    ),
  ).toBe('判定「待验证」→「支持」；清空理由；证据 1 → 2 条；添加句级标注（共 2 处）');
  expect(
    summarizeVerdictChange(
      snap({
        verdict: 'open',
        reason: '旧',
        evidence: [{ kind: 'manual', text: '旧证据' }],
        annotationCount: 2,
      }),
      snap({
        verdict: 'refuted',
        reason: '新',
        evidence: [{ kind: 'manual', text: '新证据' }],
        annotationCount: 1,
      }),
    ),
  ).toBe('判定「待验证」→「证伪」；修改理由；更新证据；句级标注 2 → 1 处');
  expect(
    summarizeVerdictChange(
      snap({ reason: 'x', annotationCount: 1 }),
      snap({ reason: '', annotationCount: 0 }),
    ),
  ).toBe('清空理由；移除全部句级标注');
  expect(
    summarizeVerdictChange(
      snap({ verdict: 'refuted', reason: '', annotationCount: 0 }),
      snap({ verdict: 'refuted', reason: '新增', annotationCount: 1 }),
    ),
  ).toBe('补充理由；添加句级标注（共 1 处）');
  expect(summarizeVerdictChange(snap(), snap())).toBe('更新记录');
});

function shuffleCreate(): string {
  return summarizeVerdictChange(
    null,
    snap({
      reason: '理由',
      evidence: [{ kind: 'manual', text: '证据' }],
      annotationCount: 1,
    }),
  );
}

test('追加历史：内容无变化不追加，最多保留最近 50 条', () => {
  const base = snap();
  expect(appendVerdictHistory([], base, snap(), '2026-12-30T00:00:00Z')).toEqual([]);
  const one = appendVerdictHistory([], null, base, '2026-12-30T00:00:00Z');
  expect(one).toHaveLength(1);
  expect(one[0]).toMatchObject({
    at: '2026-12-30T00:00:00Z',
    verdict: 'open',
    summary: '创建记录：判定「待验证」',
  });
  const next = appendVerdictHistory(
    one,
    base,
    snap({ verdict: 'supported' }),
    '2026-12-30T01:00:00Z',
  );
  expect(next).toHaveLength(2);
  expect(next[1]?.summary).toBe('判定「待验证」→「支持」');
  let history = next;
  for (let i = 0; i < HISTORY_MAX + 5; i += 1) {
    history = appendVerdictHistory(history, base, snap({ reason: `r${i}` }), `t-${i}`);
  }
  expect(history).toHaveLength(HISTORY_MAX);
  expect(history.at(-1)?.reason).toBe(`r${HISTORY_MAX + 4}`);
});

test('校验历史条目：标签式损坏项丢弃，摘要缺省为更新记录', () => {
  expect(sanitizeVerdictHistory('bad')).toEqual([]);
  const clean = sanitizeVerdictHistory([
    null,
    { at: '', verdict: 'open' },
    {
      at: 't1',
      verdict: 'bad',
      reason: '理'.repeat(1200),
      evidence: [{ text: '第 2 页' }, { foo: 1 }],
      annotationCount: 1.8,
      summary: '  摘 要  ',
    },
    { at: 't2', verdict: 'refuted', evidence: 'bad', annotationCount: -1 },
  ]);
  expect(clean).toHaveLength(2);
  expect(clean[0]).toMatchObject({
    at: 't1',
    verdict: 'open',
    annotationCount: 1,
    summary: '摘 要',
    evidence: [{ kind: 'page', text: '第 2 页', locator: '2' }],
  });
  expect(clean[0]?.reason).toHaveLength(1000);
  expect(clean[1]).toMatchObject({
    at: 't2',
    verdict: 'refuted',
    annotationCount: 0,
    summary: '更新记录',
  });
});
