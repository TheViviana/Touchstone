import { expect, test, vi } from 'vitest';
import { createMemoryGenerationStore, createMemoryPromptPackStore } from '@adapters';
import {
  DEFAULT_PROMPT_PACK_YAML,
  TouchstoneError,
  contentHashOf,
  estimateGenerationTokens,
} from '@kernel';
import type { GenerationRecord } from '@kernel';
import type { GenerationStore, PromptPackStore, SecretStore, WritingModelRequest } from '@ports';
import { createWritingService } from './writing-service';

const fixturePack = [
  'id: rewrite',
  'name: 精简改写',
  'description: 保留原意',
  'version: 2',
  'model: pack-model',
  'temperature: 0.3',
  'system: |-',
  '  严谨编辑',
  'user_template: |-',
  '  {{instruction}} / {{content}}',
].join('\n');

function serviceWith(
  overrides: {
    packs?: PromptPackStore;
    generate?: (request: WritingModelRequest) => Promise<{ content: string; model: string }>;
    secrets?: SecretStore;
    generations?: GenerationStore;
    nowMs?: () => number;
    withDefaults?: boolean;
    routeModel?: () => string;
  } = {},
) {
  const packs = overrides.packs ?? createMemoryPromptPackStore({ rewrite: fixturePack });
  const generations = overrides.generations ?? createMemoryGenerationStore();
  const generate =
    overrides.generate ?? vi.fn(async () => ({ content: '改写后的正文', model: 'served-model' }));
  let tick = 0;
  const service = createWritingService({
    packs,
    model: { generate },
    generations,
    ...(overrides.secrets ? { secrets: overrides.secrets } : {}),
    ...(overrides.nowMs
      ? { nowMs: overrides.nowMs }
      : overrides.withDefaults
        ? {}
        : { nowMs: () => (tick += 50) }),
    ...(overrides.routeModel ? { routeModel: overrides.routeModel } : {}),
    ...(overrides.withDefaults
      ? {}
      : {
          clock: { now: () => '2026-12-24T09:00:00.000Z' },
          ids: { next: (prefix: string) => `${prefix}-test-1` },
        }),
  });
  return { service, generations, generate, packs };
}

test('列出提示词包时排序、去重并标记非法 YAML，缺失项跳过', async () => {
  const packs: PromptPackStore = {
    listIds: vi.fn(async () => ['b', 'a', 'broken', 'a', 'missing']),
    load: vi.fn(async (id: string) => {
      if (id === 'missing') return null;
      if (id === 'broken') return 'id: broken\nname: 缺字段';
      return id === 'a'
        ? DEFAULT_PROMPT_PACK_YAML.replace('id: rewrite', 'id: a')
        : fixturePack.replace('id: rewrite', 'id: b');
    }),
    save: vi.fn(async () => undefined),
  };
  const { service } = serviceWith({ packs });
  const summaries = await service.listPacks();
  expect(summaries.map((item) => item.id)).toEqual(['a', 'b', 'broken']);
  expect(summaries[2]).toEqual({
    id: 'broken',
    name: 'broken',
    description: 'YAML 校验未通过，请打开修正',
    version: 0,
    valid: false,
  });
  expect(await service.loadPack('missing')).toBeNull();
});

test('校验提示词包并保存为规范 YAML；非法内容拒绝写入', async () => {
  const packs = createMemoryPromptPackStore();
  const { service } = serviceWith({ packs });
  expect(service.validatePack('id: Bad').ok).toBe(false);
  const saved = await service.savePack(
    [
      'id: polish',
      'name: 润色',
      'description:',
      'system: 编辑',
      'user_template: 改 {{content}}',
    ].join('\n'),
  );
  expect(saved.pack.id).toBe('polish');
  expect(saved.yaml).toContain('id: polish');
  expect(await packs.load('polish')).toBe(saved.yaml);
  await expect(service.savePack('id: Bad')).rejects.toMatchObject({ code: 'STATE_INVALID' });
});

test('写作模型按「路由 > 提示词包 > 默认」取用，路由为空的才回退包模型', async () => {
  const routed = vi.fn(async () => ({ content: '改写后的正文', model: 'served-model' }));
  await serviceWith({ generate: routed, routeModel: () => 'route-model' }).service.generate({
    noteId: 'note-1',
    body: '原文',
    packId: 'rewrite',
  });
  expect(routed).toHaveBeenLastCalledWith(expect.objectContaining({ model: 'route-model' }));

  const fallback = vi.fn(async () => ({ content: '改写后的正文', model: 'served-model' }));
  await serviceWith({ generate: fallback, routeModel: () => '' }).service.generate({
    noteId: 'note-1',
    body: '原文',
    packId: 'rewrite',
  });
  expect(fallback).toHaveBeenLastCalledWith(expect.objectContaining({ model: 'pack-model' }));
});

test('生成返回差异提案并记录模型、提示词哈希、耗时与 token 估算', async () => {
  const generations = createMemoryGenerationStore();
  const generate = vi.fn(async () => ({
    content: '  改写后的正文  ',
    model: 'served-model',
  }));
  let tick = 1000;
  const { service } = serviceWith({
    generations,
    generate,
    nowMs: () => {
      tick += 250;
      return tick;
    },
  });
  const body = '# 草稿\n\n原文内容';
  const proposal = await service.generate({
    noteId: 'note-1',
    body,
    packId: 'rewrite',
    instruction: '更短',
  });

  expect(generate).toHaveBeenCalledWith({
    system: '严谨编辑',
    user: '更短 / # 草稿\n\n原文内容',
    model: 'pack-model',
    temperature: 0.3,
  });
  expect(proposal.original).toBe(body);
  expect(proposal.proposal).toBe('改写后的正文');
  const promptText = '严谨编辑\n\n更短 / # 草稿\n\n原文内容';
  expect(proposal.record).toEqual({
    version: 1,
    id: 'gen-test-1',
    noteId: 'note-1',
    packId: 'rewrite',
    model: 'served-model',
    promptHash: await contentHashOf(promptText),
    durationMs: 250,
    tokenEstimate: estimateGenerationTokens(promptText, '改写后的正文'),
    createdAt: '2026-12-24T09:00:00.000Z',
  });
  expect(await service.generations()).toEqual([proposal.record]);
  expect(Object.keys(generations.snapshot())).toEqual(['.touchstone/generations/gen-test-1.json']);
});

test('未注入可选依赖也能生成，模型缺失时回落到提示词包模型再回落到 default', async () => {
  const packYaml = [
    'id: plain',
    'name: 普通',
    'description:',
    'system: 编辑',
    'user_template: 改 {{content}}',
  ].join('\n');
  const { service } = serviceWith({
    packs: createMemoryPromptPackStore({ plain: packYaml }),
    generate: async () => ({ content: '结果', model: '   ' }),
    withDefaults: true,
  });
  const proposal = await service.generate({ noteId: 'n1', body: '正文', packId: 'plain' });
  expect(proposal.record.model).toBe('default');
  expect(proposal.record.id.startsWith('gen-')).toBe(true);
  expect(proposal.record.durationMs).toBeGreaterThanOrEqual(0);
  expect(Number.isNaN(Date.parse(proposal.record.createdAt))).toBe(false);
});

test('生成前置校验：笔记 id 缺失、提示词包不存在或 YAML 非法都不请求模型', async () => {
  const generate = vi.fn(async () => ({ content: 'x', model: 'm' }));
  const { service } = serviceWith({ generate });
  await expect(
    service.generate({ noteId: '  ', body: '正文', packId: 'rewrite' }),
  ).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: '缺少笔记 id，无法记录本次生成',
  });
  await expect(
    service.generate({ noteId: 'n1', body: '正文', packId: 'absent' }),
  ).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: '提示词包不存在：absent',
  });
  const broken = serviceWith({
    packs: createMemoryPromptPackStore({ bad: 'id: bad' }),
    generate,
  }).service;
  await expect(
    broken.generate({ noteId: 'n1', body: '正文', packId: 'bad' }),
  ).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
  await expect(
    service.generate({ noteId: 'n1', body: '   ', packId: 'rewrite' }),
  ).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
  expect(generate).not.toHaveBeenCalled();
});

test('桌面钥匙串未配置或读取失败时拒绝生成并给出可操作提示', async () => {
  const generate = vi.fn(async () => ({ content: 'x', model: 'm' }));
  const missing = serviceWith({
    generate,
    secrets: { hasLlmKey: async () => false } as SecretStore,
  }).service;
  await expect(
    missing.generate({ noteId: 'n1', body: '正文', packId: 'rewrite' }),
  ).rejects.toMatchObject({
    code: 'LLM_AUTH_FAILED',
    message: '尚未配置 oMLX API Key，请先在左下角「设置 → 模型与密钥」中保存',
  });
  const failing = serviceWith({
    generate,
    secrets: {
      hasLlmKey: async () => {
        throw new Error('keychain locked');
      },
    } as unknown as SecretStore,
  }).service;
  await expect(
    failing.generate({ noteId: 'n1', body: '正文', packId: 'rewrite' }),
  ).rejects.toMatchObject({
    code: 'LLM_AUTH_FAILED',
  });
  expect(generate).not.toHaveBeenCalled();
});

test('模型错误映射与空输出、记录写入失败都会阻止返回提案', async () => {
  const auth = serviceWith({
    generate: async () => {
      throw new TouchstoneError('LLM_AUTH_FAILED', 'oMLX 鉴权失败');
    },
  }).service;
  await expect(
    auth.generate({ noteId: 'n1', body: '正文', packId: 'rewrite' }),
  ).rejects.toMatchObject({
    code: 'LLM_AUTH_FAILED',
    message: 'oMLX 鉴权失败：请检查设置中的 API Key 后重试',
  });

  const unavailable = serviceWith({
    generate: async () => {
      throw new Error('offline');
    },
  }).service;
  await expect(
    unavailable.generate({ noteId: 'n1', body: '正文', packId: 'rewrite' }),
  ).rejects.toMatchObject({ code: 'LLM_UNAVAILABLE', message: 'offline' });

  const empty = serviceWith({ generate: async () => ({ content: '  ', model: 'm' }) }).service;
  await expect(
    empty.generate({ noteId: 'n1', body: '正文', packId: 'rewrite' }),
  ).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
    message: 'AI 未返回改写内容，请重试',
  });

  const brokenGenerations = {
    save: async (record: GenerationRecord) => {
      throw new TouchstoneError('STATE_INVALID', `无法写入 ${record.id}`);
    },
    list: async () => [],
  };
  const failedSave = serviceWith({ generations: brokenGenerations as GenerationStore }).service;
  await expect(
    failedSave.generate({ noteId: 'n1', body: '正文', packId: 'rewrite' }),
  ).rejects.toMatchObject({ code: 'STATE_INVALID' });
});

const suggestionArgs = {
  noteId: 'note-1',
  title: '备份策略',
  body: '# 备份策略\n\n每周全量备份。',
  verdict: 'supported' as const,
  reason: '旧理由',
  evidence: ['第 1 页'],
};

test('AI 结论建议只返回草稿：透传路由与取消信号、不写生成记录', async () => {
  const generate = vi.fn(async (request: WritingModelRequest) => {
    expect(request.system).toContain('只输出一个 JSON 对象');
    return {
      content:
        '```json\n{"verdict":"证伪","reason":"与数据矛盾","evidence":["第 3 页","[[另一篇]] 反例"]}\n```',
      model: 'served-model',
    };
  });
  const secrets = { hasLlmKey: vi.fn(async () => true) } as unknown as SecretStore;
  const { service } = serviceWith({ generate, secrets, routeModel: () => 'verdict-model' });
  const controller = new AbortController();
  const draft = await service.suggestVerdict({
    ...suggestionArgs,
    signal: controller.signal,
  });
  expect(draft).toEqual({
    verdict: 'refuted',
    reason: '与数据矛盾',
    evidence: ['第 3 页', '[[另一篇]] 反例'],
  });
  expect(secrets.hasLlmKey).toHaveBeenCalledTimes(1);
  expect(generate).toHaveBeenCalledWith(expect.objectContaining({ model: 'verdict-model' }));
  const request = generate.mock.calls[0]?.[0];
  expect(request?.signal).toBe(controller.signal);
  expect(request?.system).toContain('只输出一个 JSON 对象');
  expect(request?.user).toContain('# 笔记：备份策略');
  expect(request?.user).toContain('当前判定：支持');
  expect(request?.user).toContain('已有理由：旧理由');
  expect(request?.user).toContain('- 第 1 页');
  expect(request?.user).toContain('每周全量备份');
  expect(await service.generations()).toEqual([]);
});

test('AI 结论建议的前置校验与错误映射：缺笔记 id、未配置密钥、模型异常、格式错误', async () => {
  const generate = vi.fn(async () => ({ content: '{"verdict":"open","reason":"x"}', model: 'm' }));
  const { service } = serviceWith({ generate });
  await expect(service.suggestVerdict({ ...suggestionArgs, noteId: '  ' })).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: '缺少笔记 id，无法生成结论建议',
  });
  expect(generate).not.toHaveBeenCalled();

  const noKey = serviceWith({
    generate,
    secrets: { hasLlmKey: async () => false } as SecretStore,
  }).service;
  await expect(noKey.suggestVerdict(suggestionArgs)).rejects.toMatchObject({
    code: 'LLM_AUTH_FAILED',
    message: '尚未配置 oMLX API Key，请先在左下角「设置 → 模型与密钥」中保存',
  });

  const failing = serviceWith({
    generate: async () => {
      throw new TouchstoneError('LLM_AUTH_FAILED', 'oMLX 鉴权失败');
    },
  }).service;
  await expect(failing.suggestVerdict(suggestionArgs)).rejects.toMatchObject({
    code: 'LLM_AUTH_FAILED',
    message: 'oMLX 鉴权失败：请检查设置中的 API Key 后重试',
  });

  const bad = serviceWith({
    generate: async () => ({ content: 'not json', model: 'm' }),
  }).service;
  await expect(bad.suggestVerdict(suggestionArgs)).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
    message: 'AI 返回的结论建议格式无法解析，请重试',
  });
  expect(await bad.generations()).toEqual([]);
});

test('服务展示文案与提示前缀按 locale 本地化，缺省保持简体', async () => {
  const brokenPacks = createMemoryPromptPackStore({ broken: 'id: broken\nname: 缺字段' });
  const { service } = serviceWith({ packs: brokenPacks });
  expect((await service.listPacks())[0]?.description).toBe('YAML 校验未通过，请打开修正');
  expect((await service.listPacks('en'))[0]?.description).toBe(
    'YAML validation failed. Open the pack to fix it.',
  );
  expect((await service.listPacks('zh-Hant'))[0]?.description).toBe('YAML 驗證未通過，請開啟修正');

  await expect(
    service.generate({ noteId: '  ', body: '正文', packId: 'broken' }, 'en'),
  ).rejects.toMatchObject({ message: 'Missing note id; this generation cannot be recorded.' });
  await expect(
    service.generate({ noteId: 'n1', body: '正文', packId: 'absent' }, 'en'),
  ).rejects.toMatchObject({ message: 'Prompt pack not found: absent' });

  const generate = vi.fn(async () => ({
    content: 'rewritten',
    model: 'm',
  }));
  const full = serviceWith({ generate });
  await full.service.generate(
    {
      noteId: 'n1',
      body: '正文',
      packId: 'rewrite',
      extraPrompt: 'shorter',
      memoryContext: 'keep facts',
    },
    'en',
  );
  const calls = generate.mock.calls as unknown as Array<[{ system: string }]>;
  const system = calls[0]?.[0]?.system ?? '';
  expect(system).toContain('Additional prompt for this request:\nshorter');
  expect(system).toContain('Long-term memory (for reference):\nkeep facts');

  const empty = serviceWith({ generate: async () => ({ content: '  ', model: 'm' }) }).service;
  await expect(
    empty.generate({ noteId: 'n1', body: '正文', packId: 'rewrite' }, 'en'),
  ).rejects.toMatchObject({
    message: 'The AI returned no rewritten content. Please try again.',
  });

  const noKey = serviceWith({
    generate,
    secrets: { hasLlmKey: async () => false } as SecretStore,
  }).service;
  await expect(
    noKey.generate({ noteId: 'n1', body: '正文', packId: 'rewrite' }, 'en'),
  ).rejects.toMatchObject({
    message:
      'oMLX API Key is not configured. Save it first in Settings → Models & Keys at the bottom left.',
  });
  await expect(noKey.suggestVerdict(suggestionArgs, 'zh-Hant')).rejects.toMatchObject({
    message: '尚未設定 oMLX API Key，請先在左下角「設定 → 模型與金鑰」中儲存',
  });

  const auth = serviceWith({
    generate: async () => {
      throw new TouchstoneError('LLM_AUTH_FAILED', 'oMLX 鉴权失败');
    },
  }).service;
  await expect(
    auth.generate({ noteId: 'n1', body: '正文', packId: 'rewrite' }, 'en'),
  ).rejects.toMatchObject({
    message: 'oMLX authentication failed. Check the API Key in settings and try again.',
  });
  await expect(
    service.suggestVerdict({ ...suggestionArgs, noteId: '  ' }, 'en'),
  ).rejects.toMatchObject({
    message: 'Missing note id; a verdict suggestion cannot be generated.',
  });
});
