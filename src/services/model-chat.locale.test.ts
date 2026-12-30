import { expect, test, vi } from 'vitest';
import { DEFAULT_CHAT_PREFERENCES } from './chat-preferences';
import { createModelAwareCitationSource, resolveChatSystemPrompt } from './model-chat';

const HANS_DEFAULT_PROMPT = [
  '你是砚（Touchstone）的知识库助手。',
  '只能依据用户提供的资料回答，不要编造资料之外的事实。',
  '引用资料时在对应句末用 [1]、[2] 这样的编号标注，编号必须对应给定资料编号。',
  '如果资料不足以回答，请明确说明“资料中未提及”，不要猜测。',
].join('\n');

const HANS_CHAT_PROMPT = [
  '你是砚（Touchstone）的知识库助手。',
  '优先依据用户提供的参考资料回答；资料不足时可以说明局限，再按你的知识给出通用回答，并标明哪些不是资料原文。',
  '引用资料时在对应句末用 [1]、[2] 这样的编号标注，编号必须对应给定资料编号。',
].join('\n');

const EN_INSTRUCTION = 'Respond in English.';
const ZH_HANT_INSTRUCTION = '請使用繁體中文回答。';

function countOf(text: string, part: string): number {
  return text.split(part).length - 1;
}

function ragFake() {
  return {
    ask: vi.fn(async () => ({ answer: '桥回答', citations: [] })),
    feedback: vi.fn(async () => undefined),
    search: vi.fn(async () => [
      { doc: 'a.md', chunk_id: 'c1', text: '原文一', section: '一', score: 0.9, rr_score: 0.9 },
      { doc: 'b.md', chunk_id: 'c2', text: '原文二', score: 0.8, rr_score: 0.8 },
    ]),
  };
}

function modelFake() {
  const chat = vi.fn(async () => ({ content: '答案 [1]' }));
  return { chat, stream: vi.fn() as never };
}

test('resolveChatSystemPrompt：zh-Hans 各模式逐字保持原提示词且不追加指令', () => {
  expect(resolveChatSystemPrompt({ ...DEFAULT_CHAT_PREFERENCES, chatMode: 'query' })).toBe(
    HANS_DEFAULT_PROMPT,
  );
  expect(resolveChatSystemPrompt({ ...DEFAULT_CHAT_PREFERENCES, chatMode: 'chat' })).toBe(
    HANS_CHAT_PROMPT,
  );
  expect(
    resolveChatSystemPrompt({
      ...DEFAULT_CHAT_PREFERENCES,
      systemPrompt: '  自定义系统提示  ',
    }),
  ).toBe('自定义系统提示');
  expect(
    resolveChatSystemPrompt({
      ...DEFAULT_CHAT_PREFERENCES,
      queryModePrompt: '  自定义 Query 提示  ',
    }),
  ).toBe('自定义 Query 提示');
  for (const prompt of [HANS_DEFAULT_PROMPT, HANS_CHAT_PROMPT]) {
    expect(prompt).not.toContain(EN_INSTRUCTION);
    expect(prompt).not.toContain(ZH_HANT_INSTRUCTION);
  }
});

test('resolveChatSystemPrompt：en / zh-Hant 选对应语种提示词，末尾追加指令一次', () => {
  const enDefault = resolveChatSystemPrompt(
    { ...DEFAULT_CHAT_PREFERENCES, chatMode: 'query' },
    'en',
  );
  expect(enDefault.startsWith('You are the knowledge base assistant of Touchstone.')).toBe(true);
  expect(enDefault).toContain('not mentioned in the materials');
  expect(countOf(enDefault, EN_INSTRUCTION)).toBe(1);
  expect(enDefault.endsWith(`\n\n${EN_INSTRUCTION}`)).toBe(true);

  const enChat = resolveChatSystemPrompt({ ...DEFAULT_CHAT_PREFERENCES, chatMode: 'chat' }, 'en');
  expect(enChat).toContain('Prefer answering based on the reference materials');
  expect(enChat.endsWith(`\n\n${EN_INSTRUCTION}`)).toBe(true);

  const hantDefault = resolveChatSystemPrompt(
    { ...DEFAULT_CHAT_PREFERENCES, chatMode: 'query' },
    'zh-Hant',
  );
  expect(hantDefault.startsWith('你是硯（Touchstone）的知識庫助手。')).toBe(true);
  expect(countOf(hantDefault, ZH_HANT_INSTRUCTION)).toBe(1);
  expect(hantDefault.endsWith(`\n\n${ZH_HANT_INSTRUCTION}`)).toBe(true);
});

test('resolveChatSystemPrompt：用户自定义 systemPrompt 与 queryModePrompt 不改写，非简体末尾追加指令', () => {
  expect(
    resolveChatSystemPrompt({ ...DEFAULT_CHAT_PREFERENCES, systemPrompt: ' Custom prompt ' }, 'en'),
  ).toBe(`Custom prompt\n\n${EN_INSTRUCTION}`);
  expect(
    resolveChatSystemPrompt(
      { ...DEFAULT_CHAT_PREFERENCES, queryModePrompt: 'My query prompt' },
      'en',
    ),
  ).toBe(`My query prompt\n\n${EN_INSTRUCTION}`);
  expect(
    resolveChatSystemPrompt({ ...DEFAULT_CHAT_PREFERENCES, systemPrompt: '自訂提示' }, 'zh-Hant'),
  ).toBe(`自訂提示\n\n${ZH_HANT_INSTRUCTION}`);
});

test('直连 buildMessages：en 使用英文提示词与标签，指令在参考资料块之后的末尾一次', async () => {
  const rag = ragFake();
  const model = modelFake();
  const source = createModelAwareCitationSource({
    rag,
    model,
    prefs: () => ({ ...DEFAULT_CHAT_PREFERENCES }),
  });
  await source.ask('question', {
    model: 'm1',
    locale: 'en',
    extraPrompt: 'Keep it short',
    memoryContext: 'Remember preferences',
  });
  const messages = (
    model.chat.mock.calls[0] as unknown as [{ messages: Array<{ role: string; content: string }> }]
  )[0].messages;
  const system = messages[0]!.content;
  expect(system.startsWith('You are the knowledge base assistant of Touchstone.')).toBe(true);
  expect(system).toContain('Requirements for this prompt:\nKeep it short');
  expect(system).toContain('Long-term memory (for reference):\nRemember preferences');
  expect(system).toContain('Reference material:\n[1] Document: a.md · Section: 一');
  expect(system).toContain('[2] Document: b.md\n原文二');
  expect(system).not.toContain('文档：');
  expect(system).not.toContain('参考资料：');
  expect(countOf(system, EN_INSTRUCTION)).toBe(1);
  expect(system.endsWith(`\n\n${EN_INSTRUCTION}`)).toBe(true);
  expect(system.indexOf('Reference material:')).toBeLessThan(system.indexOf(EN_INSTRUCTION));
});

test('直连 buildMessages：zh-Hans 保持原文形状；allowGeneral 无命中时指令仍在末尾', async () => {
  const rag = ragFake();
  const model = modelFake();
  const source = createModelAwareCitationSource({
    rag,
    model,
    prefs: () => ({ ...DEFAULT_CHAT_PREFERENCES }),
  });
  await source.ask('问题', {
    model: 'm1',
    extraPrompt: '先给要点',
    memoryContext: '我的偏好',
  });
  const hans = (
    model.chat.mock.calls[0] as unknown as [{ messages: Array<{ role: string; content: string }> }]
  )[0].messages[0]!.content;
  expect(hans.startsWith(HANS_DEFAULT_PROMPT)).toBe(true);
  expect(hans).toContain('本次提示词要求：\n先给要点');
  expect(hans).toContain('长期回忆（供参考）：\n我的偏好');
  expect(hans).toContain('参考资料：\n[1] 文档：a.md｜章节：一\n原文一');
  expect(hans).not.toContain(EN_INSTRUCTION);

  rag.search.mockResolvedValueOnce([]);
  await source.ask('随便聊聊', { model: 'm1', locale: 'en', allowGeneral: true });
  const general = (
    model.chat.mock.calls[1] as unknown as [{ messages: Array<{ role: string; content: string }> }]
  )[0].messages[0]!.content;
  expect(general).toContain('Prefer answering based on the reference materials');
  expect(general).not.toContain('Reference material:');
  expect(countOf(general, EN_INSTRUCTION)).toBe(1);
  expect(general.endsWith(`\n\n${EN_INSTRUCTION}`)).toBe(true);
});

test('直连 buildMessages：自定义 systemPrompt 在 zh-Hans 原样、en 末尾追加指令；deps.locale 兜底', async () => {
  const rag = ragFake();
  const model = modelFake();
  const source = createModelAwareCitationSource({
    rag,
    model,
    prefs: () => ({ ...DEFAULT_CHAT_PREFERENCES, systemPrompt: '自定义系统提示' }),
  });
  await source.ask('问题', { model: 'm1' });
  const hans = (
    model.chat.mock.calls[0] as unknown as [{ messages: Array<{ role: string; content: string }> }]
  )[0].messages[0]!.content;
  expect(hans.startsWith('自定义系统提示\n\n参考资料：')).toBe(true);
  expect(hans).not.toContain(EN_INSTRUCTION);

  await source.ask('question', { model: 'm1', locale: 'en' });
  const en = (
    model.chat.mock.calls[1] as unknown as [{ messages: Array<{ role: string; content: string }> }]
  )[0].messages[0]!.content;
  expect(en.startsWith('自定义系统提示\n\nReference material:')).toBe(true);
  expect(countOf(en, EN_INSTRUCTION)).toBe(1);
  expect(en.endsWith(`\n\n${EN_INSTRUCTION}`)).toBe(true);

  const englishByDefault = createModelAwareCitationSource({
    rag,
    model,
    prefs: () => ({ ...DEFAULT_CHAT_PREFERENCES }),
    locale: 'en',
  });
  await englishByDefault.ask('question', { model: 'm1' });
  const fallback = (
    model.chat.mock.calls[2] as unknown as [{ messages: Array<{ role: string; content: string }> }]
  )[0].messages[0]!.content;
  expect(fallback.startsWith('You are the knowledge base assistant of Touchstone.')).toBe(true);
  expect(fallback.endsWith(`\n\n${EN_INSTRUCTION}`)).toBe(true);
});
