import { expect, test, vi } from 'vitest';
import { createMemoryGenerationStore, createMemoryPromptPackStore } from '@adapters';
import { TouchstoneError, outputLanguageInstruction } from '@kernel';
import type { SecretStore, WritingModelRequest } from '@ports';
import { createWritingService, hasExplicitTargetLanguage } from './writing-service';

const fixturePack = [
  'id: rewrite',
  'name: 精简改写',
  'description: 保留原意',
  'version: 1',
  'system: |-',
  '  严谨编辑',
  'user_template: |-',
  '  {{instruction}} / {{content}}',
].join('\n');

function serviceWith(
  options: {
    packs?: Record<string, string>;
    generate?: (request: WritingModelRequest) => Promise<{ content: string; model: string }>;
    secrets?: SecretStore;
    routeModel?: () => string;
  } = {},
) {
  const packs = createMemoryPromptPackStore(options.packs ?? { rewrite: fixturePack });
  const generate =
    options.generate ?? vi.fn(async () => ({ content: '改写后的正文', model: 'served-model' }));
  const service = createWritingService({
    packs,
    model: { generate },
    generations: createMemoryGenerationStore(),
    clock: { now: () => '2026-12-24T09:00:00.000Z' },
    ids: { next: (prefix: string) => `${prefix}-locale-1` },
    ...(options.secrets ? { secrets: options.secrets } : {}),
    ...(options.routeModel ? { routeModel: options.routeModel } : {}),
  });
  return { service, generate };
}

function callsOf(
  generate: (request: WritingModelRequest) => Promise<unknown>,
): WritingModelRequest[] {
  return (generate as unknown as { mock: { calls: Array<[WritingModelRequest]> } }).mock.calls.map(
    (call) => call[0],
  );
}

function systemOf(generate: (request: WritingModelRequest) => Promise<unknown>): string {
  return callsOf(generate).at(-1)?.system ?? '';
}

test('hasExplicitTargetLanguage 识别中英文显式目标语言指令，普通改写不误判', () => {
  expect(hasExplicitTargetLanguage('请把正文译成英文')).toBe(true);
  expect(hasExplicitTargetLanguage('将内容翻译为日文')).toBe(true);
  expect(hasExplicitTargetLanguage('把这段话翻譯成英文')).toBe(true);
  expect(hasExplicitTargetLanguage('Translate the note into Japanese')).toBe(true);
  expect(hasExplicitTargetLanguage('Rewrite the text into English')).toBe(true);
  expect(
    hasExplicitTargetLanguage(
      '你是一名严谨的中文编辑。保留事实、数字、引用与 Markdown 结构，只改写表达。',
    ),
  ).toBe(false);
  expect(hasExplicitTargetLanguage('Rewrite the note concisely and keep Markdown structure.')).toBe(
    false,
  );
  expect(hasExplicitTargetLanguage(undefined, '')).toBe(false);
});

test('写作默认路径：zh-Hans 永不追加输出语言指令，en/zh-Hant 末尾各追加一次', async () => {
  const zh = serviceWith();
  await zh.service.generate({ noteId: 'n1', body: '原文', packId: 'rewrite' });
  expect(systemOf(zh.generate)).toBe('严谨编辑');

  const en = serviceWith();
  await en.service.generate({ noteId: 'n1', body: '原文', packId: 'rewrite' }, 'en');
  const enSystem = systemOf(en.generate);
  expect(enSystem).toBe(`严谨编辑\n\n${outputLanguageInstruction('en')}`);
  expect(enSystem.split(outputLanguageInstruction('en')).length - 1).toBe(1);

  const hant = serviceWith();
  await hant.service.generate({ noteId: 'n1', body: '原文', packId: 'rewrite' }, 'zh-Hant');
  const hantSystem = systemOf(hant.generate);
  expect(hantSystem).toBe(`严谨编辑\n\n${outputLanguageInstruction('zh-Hant')}`);
  expect(hantSystem.split(outputLanguageInstruction('zh-Hant')).length - 1).toBe(1);
});

test('含显式目标语言的提示词包或写作要求在 en 下不追加界面输出语言指令', async () => {
  const translatePack = [
    'id: to-en',
    'name: 译成英文',
    'description: 保留原意',
    'version: 1',
    'system: |-',
    '  把下面的正文译成英文，只输出译文。',
    'user_template: |-',
    '  {{instruction}} {{content}}',
  ].join('\n');
  const fromPack = serviceWith({ packs: { 'to-en': translatePack } });
  await fromPack.service.generate({ noteId: 'n1', body: '原文', packId: 'to-en' }, 'en');
  expect(systemOf(fromPack.generate)).toBe('把下面的正文译成英文，只输出译文。');
  expect(systemOf(fromPack.generate)).not.toContain('Respond in English.');

  const enTemplatePack = [
    'id: translate-en',
    'name: Translate',
    'description: translate',
    'version: 1',
    'system: |-',
    '  You are a translator. Translate the user content into English.',
    'user_template: |-',
    '  {{instruction}} {{content}}',
  ].join('\n');
  const fromTemplate = serviceWith({ packs: { 'translate-en': enTemplatePack } });
  await fromTemplate.service.generate({ noteId: 'n1', body: '原文', packId: 'translate-en' }, 'en');
  expect(systemOf(fromTemplate.generate)).toBe(
    'You are a translator. Translate the user content into English.',
  );

  const fromInstruction = serviceWith();
  await fromInstruction.service.generate(
    { noteId: 'n1', body: '原文', packId: 'rewrite', instruction: '请把正文译为英文' },
    'en',
  );
  expect(systemOf(fromInstruction.generate)).toBe('严谨编辑');
});

test('用户自定义提示词包不自动翻译：en 下正文保持原样，仅追加输出语言指令', async () => {
  const custom = [
    'id: custom',
    'name: 我的模板',
    'description: 自定义',
    'version: 1',
    'system: |-',
    '  按我的风格改写：保留口语。',
    'user_template: |-',
    '  {{instruction}} {{content}}',
  ].join('\n');
  const { service, generate } = serviceWith({ packs: { custom } });
  await service.generate({ noteId: 'n1', body: '原文', packId: 'custom' }, 'en');
  const system = systemOf(generate);
  expect(system).toContain('按我的风格改写：保留口语。');
  expect(system.endsWith(outputLanguageInstruction('en'))).toBe(true);
});

test('validatePack / savePack 把 locale 传给提示词包校验，缺省保持简体', async () => {
  const { service } = serviceWith();
  const zh = service.validatePack('id: Bad');
  expect(zh.ok).toBe(false);
  expect(zh.errors.join(' ')).toContain('id 只能包含');

  const en = service.validatePack('id: Bad', 'en');
  expect(en.ok).toBe(false);
  expect(en.errors.length).toBeGreaterThan(0);
  expect(en.errors).not.toEqual(zh.errors);

  await expect(service.savePack('id: Bad', 'en')).rejects.toMatchObject({ code: 'STATE_INVALID' });
  const zhError = await service.savePack('id: Bad').catch((error: unknown) => error);
  const enError = await service.savePack('id: Bad', 'en').catch((error: unknown) => error);
  expect(zhError).toBeInstanceOf(TouchstoneError);
  expect(enError).toBeInstanceOf(TouchstoneError);
  expect((enError as TouchstoneError).message).not.toBe((zhError as TouchstoneError).message);
});

test('结论建议按 locale 生成提示词并本地化解析错误', async () => {
  const args = {
    noteId: 'n1',
    title: '备份策略',
    body: '正文',
    verdict: 'supported' as const,
    reason: '旧理由',
    evidence: ['第 1 页'],
  };
  const validDraft = () =>
    vi.fn(async () => ({
      content: '{"verdict":"supported","reason":"ok","evidence":[]}',
      model: 'm',
    }));
  const en = serviceWith({ generate: validDraft() });
  await en.service.suggestVerdict(args, 'en');
  const enSystem = systemOf(en.generate);
  expect(enSystem).toContain('review assistant for note verdict checks');
  expect(enSystem.endsWith(outputLanguageInstruction('en'))).toBe(true);
  expect(enSystem.split(outputLanguageInstruction('en')).length - 1).toBe(1);
  const enUser = callsOf(en.generate)[0]?.user ?? '';
  expect(enUser).toContain('# Note: 备份策略');
  expect(enUser).toContain('Current verdict: Supported');

  const zh = serviceWith({ generate: validDraft() });
  await zh.service.suggestVerdict(args);
  expect(systemOf(zh.generate)).toContain('你是笔记结论检验的审阅助手。');
  expect(systemOf(zh.generate)).not.toContain(outputLanguageInstruction('en'));

  const bad = serviceWith({ generate: async () => ({ content: 'not json', model: 'm' }) });
  await expect(bad.service.suggestVerdict(args, 'en')).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
    message: 'The AI verdict suggestion could not be parsed. Please try again.',
  });
});
