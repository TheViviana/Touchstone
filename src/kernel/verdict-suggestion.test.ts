import { expect, test } from 'vitest';
import { TouchstoneError } from './errors';
import { buildVerdictSuggestionMessages, parseVerdictSuggestion } from './verdict-suggestion';

test('组装结论建议消息：带标题、当前判定、已有记录与正文，空字段给出占位与超长截断', () => {
  const full = buildVerdictSuggestionMessages({
    title: '备份策略',
    body: '# 备份策略\n\n每周全量备份。',
    verdict: 'open',
    reason: '还没核对来源',
    evidence: ['第 12 页原文', 'https://example.org/ref'],
  });
  expect(full.system).toContain('只输出一个 JSON 对象');
  expect(full.system).toContain('不要编造来源');
  expect(full.user).toContain('# 笔记：备份策略');
  expect(full.user).toContain('当前判定：待验证');
  expect(full.user).toContain('已有理由：还没核对来源');
  expect(full.user).toContain('- 第 12 页原文');
  expect(full.user).toContain('- https://example.org/ref');
  expect(full.user).toContain('每周全量备份。');

  const empty = buildVerdictSuggestionMessages({
    title: '  ',
    body: '',
    verdict: 'refuted',
    reason: ' ',
    evidence: [],
  });
  expect(empty.user).toContain('# 笔记：（无标题）');
  expect(empty.user).toContain('当前判定：证伪');
  expect(empty.user).toContain('已有理由：（未填写）');
  expect(empty.user).toContain('已有证据：（未填写）');
  expect(empty.user).toContain('（正文为空）');

  const long = buildVerdictSuggestionMessages({
    title: '长文',
    body: '甲'.repeat(9000),
    verdict: 'supported',
    reason: '有依据',
    evidence: ['> 引文'],
  });
  expect(long.user).toContain('…（正文过长已截断）');
  expect(long.user.length).toBeLessThan(8500);
});

test('解析建议草稿：容忍代码围栏与说明文字，支持中文判定别名与对象证据', () => {
  expect(
    parseVerdictSuggestion(
      '```json\n{"verdict":"supported","reason":"  与来源一致  ","evidence":["第 3 页","https://example.org/a",""]}\n```',
    ),
  ).toEqual({
    verdict: 'supported',
    reason: '与来源一致',
    evidence: ['第 3 页', 'https://example.org/a'],
  });
  expect(
    parseVerdictSuggestion(
      '说明：{"verdict":"证伪","reason":"与数据矛盾","evidence":[{"text":"[[另一篇]] 反例"}]} 完毕',
    ),
  ).toEqual({ verdict: 'refuted', reason: '与数据矛盾', evidence: ['[[另一篇]] 反例'] });
  expect(
    parseVerdictSuggestion('{"verdict":"OPEN","reason":"证据不足","evidence":"第 1 页"}'),
  ).toEqual({ verdict: 'open', reason: '证据不足', evidence: ['第 1 页'] });
  // 缺失或非法的 evidence 字段按空证据处理，不影响理由草稿成立。
  expect(parseVerdictSuggestion('{"verdict":"open","reason":"只有理由","evidence":123}')).toEqual({
    verdict: 'open',
    reason: '只有理由',
    evidence: [],
  });
  // 证据是唯一可用内容也可成立；证据行按结构化上限裁剪（20 条 × 300 字）。
  const many = Array.from({ length: 25 }, (_, index) => `第 ${index + 1} 页`);
  const draft = parseVerdictSuggestion(
    JSON.stringify({ verdict: '待验证', reason: '', evidence: many }),
  );
  expect(draft.verdict).toBe('open');
  expect(draft.reason).toBe('');
  expect(draft.evidence).toHaveLength(20);
  const longReason = parseVerdictSuggestion(
    JSON.stringify({ verdict: 'supported', reason: '理'.repeat(1200), evidence: [] }),
  );
  expect(longReason.reason).toHaveLength(1000);
});

test('建议草稿解析失败给出可读错误，不返回半成品', () => {
  const cases: [string, string][] = [
    ['', 'AI 返回的结论建议格式无法解析，请重试'],
    ['不是 JSON', 'AI 返回的结论建议格式无法解析，请重试'],
    ['[1,2]', 'AI 返回的结论建议格式无法解析，请重试'],
    ['{"verdict":"不确定","reason":"x"}', 'AI 未返回有效的建议判定，请重试'],
    ['{"verdict":"open","reason":"","evidence":[]}', 'AI 未返回可用的建议内容，请重试'],
    ['{"verdict":"open","reason":" ","evidence":[""]}', 'AI 未返回可用的建议内容，请重试'],
  ];
  for (const [raw, message] of cases) {
    let caught: unknown;
    try {
      parseVerdictSuggestion(raw);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(TouchstoneError);
    expect(caught).toMatchObject({ code: 'LLM_UNAVAILABLE', message });
  }
  expect(() => parseVerdictSuggestion('{"verdict":1,"reason":"x"}')).toThrow(TouchstoneError);
});
