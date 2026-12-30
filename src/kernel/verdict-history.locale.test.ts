import { expect, test } from 'vitest';
import {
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

test('zh-Hans：创建、判定/理由/证据/标注变化与无变化摘要逐字不变', () => {
  expect(
    summarizeVerdictChange(
      null,
      snap({ reason: '理由', evidence: [{ kind: 'manual', text: '证据' }], annotationCount: 1 }),
    ),
  ).toBe('创建记录：判定「待验证」，带理由，证据 1 条，句级标注 1 处');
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
  expect(summarizeVerdictChange(snap(), snap(), 'zh-Hans')).toBe('更新记录');
});

test('en：摘要用英文模板与单复数，分支覆盖与 zh-Hans 一一对应', () => {
  expect(
    summarizeVerdictChange(
      null,
      snap({ reason: '理由', evidence: [{ kind: 'manual', text: '证据' }], annotationCount: 1 }),
      'en',
    ),
  ).toBe(
    'Record created: verdict "To verify", with reason, 1 evidence item, 1 sentence annotation',
  );
  expect(
    summarizeVerdictChange(
      null,
      snap({
        reason: 'r',
        evidence: [
          { kind: 'manual', text: 'a' },
          { kind: 'manual', text: 'b' },
        ],
        annotationCount: 2,
      }),
      'en',
    ),
  ).toBe(
    'Record created: verdict "To verify", with reason, 2 evidence items, 2 sentence annotations',
  );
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
      'en',
    ),
  ).toBe(
    'verdict "To verify" → "Supported"; reason cleared; evidence items 1 → 2; added 2 sentence annotations',
  );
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
      'en',
    ),
  ).toBe(
    'verdict "To verify" → "Refuted"; reason changed; evidence updated; sentence annotations 2 → 1',
  );
  expect(
    summarizeVerdictChange(
      snap({ reason: 'x', annotationCount: 1 }),
      snap({ reason: '', annotationCount: 0 }),
      'en',
    ),
  ).toBe('reason cleared; removed all sentence annotations');
  expect(
    summarizeVerdictChange(
      snap({ verdict: 'refuted', reason: '', annotationCount: 0 }),
      snap({ verdict: 'refuted', reason: '新增', annotationCount: 1 }),
      'en',
    ),
  ).toBe('reason added; added 1 sentence annotation');
  expect(summarizeVerdictChange(snap(), snap(), 'en')).toBe('record updated');
});

test('zh-Hant：摘要用繁体模板与繁体判定标签', () => {
  expect(
    summarizeVerdictChange(
      null,
      snap({ reason: '理由', evidence: [{ kind: 'manual', text: '证据' }], annotationCount: 1 }),
      'zh-Hant',
    ),
  ).toBe('創建記錄：判定「待驗證」，帶理由，證據 1 條，句級標註 1 處');
  expect(
    summarizeVerdictChange(
      snap({ verdict: 'open', reason: '', annotationCount: 0 }),
      snap({ verdict: 'supported', reason: '新', annotationCount: 1 }),
      'zh-Hant',
    ),
  ).toBe('判定「待驗證」→「支持」；補充理由；新增句級標註（共 1 處）');
  expect(summarizeVerdictChange(snap(), snap(), 'zh-Hant')).toBe('更新記錄');
});

test('appendVerdictHistory 按 locale 生成新摘要，sanitizeVerdictHistory 回退与旧摘要保持', () => {
  const en = appendVerdictHistory([], null, snap({ reason: 'r' }), 't1', 'en');
  expect(en[0]?.summary).toBe('Record created: verdict "To verify", with reason');
  const next = appendVerdictHistory(
    en,
    snap({ reason: 'r' }),
    snap({ verdict: 'refuted', reason: 'r' }),
    't2',
    'en',
  );
  expect(next.map((item) => item.summary)).toEqual([
    'Record created: verdict "To verify", with reason',
    'verdict "To verify" → "Refuted"',
  ]);

  expect(sanitizeVerdictHistory([{ at: 't1' }])[0]?.summary).toBe('更新记录');
  expect(sanitizeVerdictHistory([{ at: 't1' }], 'en')[0]?.summary).toBe('record updated');
  expect(sanitizeVerdictHistory([{ at: 't1' }], 'zh-Hant')[0]?.summary).toBe('更新記錄');
  expect(sanitizeVerdictHistory([{ at: 't1', summary: '已落盤摘要' }], 'en')[0]?.summary).toBe(
    '已落盤摘要',
  );
});
