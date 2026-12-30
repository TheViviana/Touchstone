import { expect, test } from 'vitest';
import { TouchstoneError } from './errors';
import { outputLanguageInstruction } from './i18n';
import { buildVerdictSuggestionMessages, parseVerdictSuggestion } from './verdict-suggestion';
import type { VerdictSuggestionInput } from './verdict-suggestion';

const ZH_SYSTEM = [
  '你是笔记结论检验的审阅助手。请阅读笔记正文与已有结论记录，给出「支持 / 证伪 / 待验证」三态中的一个建议判定，并起草理由与证据。',
  '规则：',
  '1. 只依据笔记正文和已记录的证据；不要编造来源、页码、链接或引文。',
  '2. 「证伪」表示笔记承载的主张已被证据推翻，理由写明反例或矛盾点；「待验证」表示依据不足。',
  '3. 证据每行一条，沿用这些写法：第 12 页 / p.12、https://…、[[笔记标题]]、> 原文引用、或简短手写说明。',
  '4. 只输出一个 JSON 对象，不要 Markdown 代码块或额外解释；字段：{"verdict":"supported|refuted|open","reason":"不超过1000字的理由","evidence":["证据行"]}。',
].join('\n');

const input: VerdictSuggestionInput = {
  title: '备份策略',
  body: '# 备份策略\n\n每周全量备份。',
  verdict: 'open',
  reason: '还没核对来源',
  evidence: ['第 12 页原文', 'https://example.org/ref'],
};

test('zh-Hans：system 与 user 逐字保持原有简体输出', () => {
  const messages = buildVerdictSuggestionMessages(input);
  expect(messages.system).toBe(ZH_SYSTEM);
  expect(messages.user).toBe(
    [
      '# 笔记：备份策略',
      '当前判定：待验证',
      '已有理由：还没核对来源',
      '已有证据：\n- 第 12 页原文\n- https://example.org/ref',
      '',
      '## 笔记正文',
      '# 备份策略\n\n每周全量备份。',
    ].join('\n'),
  );

  const empty = buildVerdictSuggestionMessages({
    ...input,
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
  expect(empty.system).toBe(ZH_SYSTEM);

  const long = buildVerdictSuggestionMessages({ ...input, body: '甲'.repeat(9000) });
  expect(long.user).toContain('\n…（正文过长已截断）');
});

test('en：system 用英文模板且末尾只追加一次输出语言指令，user 标签英文但用户数据不翻译', () => {
  const messages = buildVerdictSuggestionMessages(input, 'en');
  expect(messages.system).toContain('review assistant for note verdict checks');
  expect(messages.system).not.toContain('你是笔记结论检验');
  expect(messages.system).not.toContain('|');
  expect(messages.system.endsWith(outputLanguageInstruction('en'))).toBe(true);
  expect(messages.system.split(outputLanguageInstruction('en')).length - 1).toBe(1);
  expect(messages.user).toBe(
    [
      '# Note: 备份策略',
      'Current verdict: To verify',
      'Existing reason: 还没核对来源',
      'Existing evidence: \n- 第 12 页原文\n- https://example.org/ref',
      '',
      '## Note body',
      '# 备份策略\n\n每周全量备份。',
    ].join('\n'),
  );

  const empty = buildVerdictSuggestionMessages(
    { ...input, title: '', body: '', reason: '', evidence: [] },
    'en',
  );
  expect(empty.user).toContain('# Note: (untitled)');
  expect(empty.user).toContain('Existing reason: (not filled in)');
  expect(empty.user).toContain('Existing evidence: (not filled in)');
  expect(empty.user).toContain('(the note body is empty)');
});

test('zh-Hant：system 用繁体模板并追加繁体输出语言指令一次，user 标签繁体', () => {
  const messages = buildVerdictSuggestionMessages(input, 'zh-Hant');
  expect(messages.system).toContain('你是筆記結論檢驗的審閱助手');
  expect(messages.system).not.toContain('你是笔记结论检验');
  expect(messages.system.endsWith(outputLanguageInstruction('zh-Hant'))).toBe(true);
  expect(messages.system.split(outputLanguageInstruction('zh-Hant')).length - 1).toBe(1);
  expect(messages.user).toContain('# 筆記：备份策略');
  expect(messages.user).toContain('目前判定：待驗證');
  expect(messages.user).toContain('已有理由：还没核对来源');
  expect(messages.user).toContain('已有證據：\n- 第 12 页原文');
  expect(messages.user).toContain('## 筆記正文');
});

test('parseVerdictSuggestion 三条错误消息按 locale 本地化，缺省简体逐字不变', () => {
  const zhCases: [string, string][] = [
    ['', 'AI 返回的结论建议格式无法解析，请重试'],
    ['{"verdict":"不确定","reason":"x"}', 'AI 未返回有效的建议判定，请重试'],
    ['{"verdict":"open","reason":"","evidence":[]}', 'AI 未返回可用的建议内容，请重试'],
  ];
  for (const [raw, message] of zhCases) {
    expect(() => parseVerdictSuggestion(raw)).toThrow(message);
    expect(() => parseVerdictSuggestion(raw, 'zh-Hans')).toThrow(message);
  }

  const enCases: [string, string][] = [
    ['', 'The AI verdict suggestion could not be parsed. Please try again.'],
    [
      '{"verdict":"maybe","reason":"x"}',
      'The AI did not return a valid suggested verdict. Please try again.',
    ],
    [
      '{"verdict":"open","reason":"","evidence":[]}',
      'The AI did not return usable suggestion content. Please try again.',
    ],
  ];
  for (const [raw, message] of enCases) {
    try {
      parseVerdictSuggestion(raw, 'en');
      throw new Error('expected parseVerdictSuggestion to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(TouchstoneError);
      expect(error).toMatchObject({ code: 'LLM_UNAVAILABLE', message });
    }
  }

  expect(() => parseVerdictSuggestion('', 'zh-Hant')).toThrow(
    'AI 回傳的結論建議格式無法解析，請重試',
  );
  expect(() => parseVerdictSuggestion('{"verdict":"x","reason":"x"}', 'zh-Hant')).toThrow(
    'AI 未回傳有效的建議判定，請重試',
  );
  expect(() => parseVerdictSuggestion('{"verdict":"open"}', 'zh-Hant')).toThrow(
    'AI 未回傳可用的建議內容，請重試',
  );
});
