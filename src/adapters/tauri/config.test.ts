import { expect, test, vi } from 'vitest';
import type { AppConfigValues } from '@ports';
import { configFromPayload, configToPayload, createTauriConfigStore } from './config';
import type { InvokeFn } from './fs';

const VALUES: AppConfigValues = {
  workspace: ' /tmp/ws ',
  ragUrl: ' http://127.0.0.1:8010 ',
  llmUrl: 'http://127.0.0.1:8000',
  anythingllmUrl: 'http://127.0.0.1:3001',
  ragWorkspace: 'rag2',
  pdfEngine: 'mineru',
  imageEngine: 'auto',
  mineruBin: ' /opt/bin/mineru-kit ',
  mineruTier: 'advanced',
  mineruOcrMode: 'auto',
  mineruMode: 'official',
  mineruUploadConsent: true,
  ragToolsDir: ' /tools ',
  ragPython: ' python3 ',
  llmModel: ' 中文主力MoE-日常对话/Agent ',
  ragEmbedModel: ' bge-m3-mlx-4bit ',
  ragChunkMaxChars: 800,
  ragChunkMinChars: 160,
  ragChunkOverlap: 120,
  ragSectionMaxChars: 2000,
  ragEngine: 'builtin',
  ragTopn: 8,
  ragPool: 40,
  ragMinScore: 0,
  ragRerank: false,
  ragRerankModel: 'bge-reranker-v2-m3',
  ragCrossLingual: true,
  ragContextual: 'deterministic',
  privacyRedact: true,
  assistantMemory: 'vector',
  ragSelfCheck: 'advisory',
  agentTools: true,
  imageUrl: '',
  imageModel: '',
  imageSize: '1024x1024',
  imageCount: 1,
  imageTimeoutMs: 120000,
  ttsUrl: '',
  ttsModel: '',
  ttsVoice: 'alloy',
  ttsSpeed: 1,
  ttsFormat: 'mp3',
  sttUrl: '',
  sttModel: '',
  routeChatModel: '',
  routeWritingModel: '',
  routeTranslateModel: '',
};

test('配置负载双向映射：snake_case ↔ camelCase，缺失字段回退默认值', () => {
  const payload = configToPayload(VALUES);
  expect(payload).toMatchObject({
    workspace: '/tmp/ws',
    rag_url: 'http://127.0.0.1:8010',
    pdf_engine: 'mineru',
    image_engine: 'auto',
    mineru_mode: 'official',
    mineru_upload_consent: true,
    rag_tools_dir: '/tools',
    rag_python: 'python3',
    llm_model: '中文主力MoE-日常对话/Agent',
    rag_embed_model: 'bge-m3-mlx-4bit',
    rag_chunk_max_chars: 800,
    rag_chunk_min_chars: 160,
    rag_chunk_overlap: 120,
    rag_section_max_chars: 2000,
    rag_contextual: 'deterministic',
    privacy_redact: true,
    assistant_memory: 'vector',
    rag_self_check: 'advisory',
    rag_cross_lingual: true,
    agent_tools: true,
  });
  expect(configFromPayload(payload)).toEqual({
    ...VALUES,
    workspace: '/tmp/ws',
    ragUrl: 'http://127.0.0.1:8010',
    mineruBin: '/opt/bin/mineru-kit',
    ragToolsDir: '/tools',
    ragPython: 'python3',
    llmModel: '中文主力MoE-日常对话/Agent',
    ragEmbedModel: 'bge-m3-mlx-4bit',
  });

  expect(configFromPayload(null)).toMatchObject({
    ragUrl: 'http://127.0.0.1:8010',
    pdfEngine: 'builtin',
    imageEngine: 'builtin',
    mineruTier: 'standard',
    mineruOcrMode: 'ocr',
    mineruMode: 'local',
    mineruUploadConsent: false,
    llmModel: '',
    ragEmbedModel: 'bge-m3-mlx-4bit',
    ragChunkMaxChars: 700,
    ragChunkMinChars: 150,
    ragChunkOverlap: 110,
    ragSectionMaxChars: 1800,
  });
  expect(configFromPayload('bad')).toMatchObject({ pdfEngine: 'builtin', imageEngine: 'builtin' });
  expect(
    configFromPayload({
      pdf_engine: 'nope',
      image_engine: 'nope',
      mineru_tier: 'nope',
      mineru_ocr_mode: 'nope',
      mineru_mode: 'nope',
      mineru_upload_consent: 'true',
      rag_chunk_max_chars: 'bad',
      rag_chunk_min_chars: -1,
      rag_chunk_overlap: 0,
      rag_section_max_chars: 0,
    }),
  ).toMatchObject({
    pdfEngine: 'builtin',
    imageEngine: 'builtin',
    mineruTier: 'standard',
    mineruOcrMode: 'ocr',
    mineruMode: 'local',
    mineruUploadConsent: false,
    llmModel: '',
    ragEmbedModel: 'bge-m3-mlx-4bit',
    ragChunkMaxChars: 700,
    ragChunkMinChars: 150,
    ragChunkOverlap: 110,
    ragSectionMaxChars: 1800,
  });
});

test('配置适配器调用 config_load/config_save 并用领域错误包装失败', async () => {
  const invoke = vi.fn<InvokeFn>(async (command) => {
    if (command === 'config_load') return { ...configToPayload(VALUES) };
    if (command === 'config_save') return { ...configToPayload(VALUES), rag_url: 'http://x' };
    throw new Error('unexpected');
  });
  const store = createTauriConfigStore(invoke);

  await expect(store.load()).resolves.toMatchObject({
    pdfEngine: 'mineru',
    imageEngine: 'auto',
    mineruMode: 'official',
  });
  await expect(store.save(VALUES)).resolves.toMatchObject({ ragUrl: 'http://x' });
  expect(invoke).toHaveBeenCalledWith('config_save', { config: configToPayload(VALUES) });

  const failing = createTauriConfigStore(
    vi.fn<InvokeFn>(async () => {
      throw { code: 'CONFIG_INVALID', message: '官方 MinerU API 需要显式确认' };
    }),
  );
  await expect(failing.load()).rejects.toMatchObject({
    code: 'CONFIG_INVALID',
    message: '官方 MinerU API 需要显式确认',
  });
  const broken = createTauriConfigStore(
    vi.fn<InvokeFn>(async () => {
      throw new Error('boom');
    }),
  );
  await expect(broken.save(VALUES)).rejects.toMatchObject({ code: 'CONFIG_INVALID' });
});
