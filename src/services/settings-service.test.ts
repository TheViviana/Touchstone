import { expect, test, vi } from 'vitest';
import type { AppConfigStore, AppConfigValues, SecretStore } from '@ports';
import { MAX_LLM_KEY_BYTES, createSettingsService, normalizeLlmKey } from './settings-service';

function store(overrides: Partial<SecretStore> = {}): SecretStore & {
  hasLlmKey: ReturnType<typeof vi.fn>;
  setLlmKey: ReturnType<typeof vi.fn>;
  clearLlmKey: ReturnType<typeof vi.fn>;
  hasMineruKey: ReturnType<typeof vi.fn>;
  setMineruKey: ReturnType<typeof vi.fn>;
  clearMineruKey: ReturnType<typeof vi.fn>;
  hasImageKey: ReturnType<typeof vi.fn>;
  setImageKey: ReturnType<typeof vi.fn>;
  clearImageKey: ReturnType<typeof vi.fn>;
  hasTtsKey: ReturnType<typeof vi.fn>;
  setTtsKey: ReturnType<typeof vi.fn>;
  clearTtsKey: ReturnType<typeof vi.fn>;
  hasSttKey: ReturnType<typeof vi.fn>;
  setSttKey: ReturnType<typeof vi.fn>;
  clearSttKey: ReturnType<typeof vi.fn>;
} {
  return {
    hasLlmKey: vi.fn(async () => false),
    setLlmKey: vi.fn(async () => undefined),
    clearLlmKey: vi.fn(async () => undefined),
    hasMineruKey: vi.fn(async () => false),
    setMineruKey: vi.fn(async () => undefined),
    clearMineruKey: vi.fn(async () => undefined),
    hasImageKey: vi.fn(async () => false),
    setImageKey: vi.fn(async () => undefined),
    clearImageKey: vi.fn(async () => undefined),
    hasTtsKey: vi.fn(async () => false),
    setTtsKey: vi.fn(async () => undefined),
    clearTtsKey: vi.fn(async () => undefined),
    hasSttKey: vi.fn(async () => false),
    setSttKey: vi.fn(async () => undefined),
    clearSttKey: vi.fn(async () => undefined),
    ...overrides,
  } as SecretStore & {
    hasLlmKey: ReturnType<typeof vi.fn>;
    setLlmKey: ReturnType<typeof vi.fn>;
    clearLlmKey: ReturnType<typeof vi.fn>;
    hasMineruKey: ReturnType<typeof vi.fn>;
    setMineruKey: ReturnType<typeof vi.fn>;
    clearMineruKey: ReturnType<typeof vi.fn>;
    hasImageKey: ReturnType<typeof vi.fn>;
    setImageKey: ReturnType<typeof vi.fn>;
    clearImageKey: ReturnType<typeof vi.fn>;
    hasTtsKey: ReturnType<typeof vi.fn>;
    setTtsKey: ReturnType<typeof vi.fn>;
    clearTtsKey: ReturnType<typeof vi.fn>;
    hasSttKey: ReturnType<typeof vi.fn>;
    setSttKey: ReturnType<typeof vi.fn>;
    clearSttKey: ReturnType<typeof vi.fn>;
  };
}

const CONFIG: AppConfigValues = {
  workspace: '/tmp/ws',
  ragUrl: 'http://127.0.0.1:8010',
  llmUrl: 'http://127.0.0.1:8000',
  anythingllmUrl: 'http://127.0.0.1:3001',
  ragWorkspace: 'rag2',
  pdfEngine: 'mineru',
  imageEngine: 'builtin',
  mineruBin: '',
  mineruTier: 'standard',
  mineruOcrMode: 'ocr',
  mineruMode: 'local',
  mineruUploadConsent: false,
  ragToolsDir: '',
  ragPython: 'python3',
  llmModel: '',
  ragEmbedModel: 'bge-m3-mlx-4bit',
  ragChunkMaxChars: 700,
  ragChunkMinChars: 150,
  ragChunkOverlap: 110,
  ragSectionMaxChars: 1800,
  ragEngine: 'builtin',
  ragTopn: 8,
  ragPool: 40,
  ragMinScore: 0,
  ragRerank: false,
  ragRerankModel: 'bge-reranker-v2-m3',
  ragCrossLingual: false,
  ragContextual: 'off',
  privacyRedact: false,
  assistantMemory: 'keyword',
  ragSelfCheck: 'off',
  agentTools: false,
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

test('Key 规范化：去空白、拒空串/控制字符/超长值', () => {
  expect(normalizeLlmKey('  sk-live\n')).toBe('sk-live');
  expect(() => normalizeLlmKey('   ')).toThrow('API key cannot be empty');
  expect(() => normalizeLlmKey('sk\nkey')).toThrow('Invalid API key format');
  expect(() => normalizeLlmKey('a'.repeat(MAX_LLM_KEY_BYTES + 1))).toThrow(
    'Invalid API key format',
  );
});

test('状态、保存与清除转给本地凭据端口，保存前先规范化', async () => {
  const secrets = store({ hasLlmKey: vi.fn(async () => true) });
  const service = createSettingsService({ secrets });

  await expect(service.llmKeyStatus()).resolves.toBe('configured');
  secrets.hasLlmKey.mockResolvedValueOnce(false);
  await expect(service.llmKeyStatus()).resolves.toBe('missing');

  await service.saveLlmKey('  sk-saved  ');
  expect(secrets.setLlmKey).toHaveBeenCalledWith('sk-saved');

  await service.clearLlmKey();
  expect(secrets.clearLlmKey).toHaveBeenCalledTimes(1);
});

test('MinerU Key 走同一套校验与端口，状态/保存/清除互不影响', async () => {
  const secrets = store({ hasMineruKey: vi.fn(async () => true) });
  const service = createSettingsService({ secrets });

  await expect(service.mineruKeyStatus()).resolves.toBe('configured');
  await service.saveMineruKey('  mu-token  ');
  expect(secrets.setMineruKey).toHaveBeenCalledWith('mu-token');
  await service.clearMineruKey();
  expect(secrets.clearMineruKey).toHaveBeenCalledTimes(1);
  expect(secrets.setLlmKey).not.toHaveBeenCalled();

  await expect(service.saveMineruKey('  ')).rejects.toMatchObject({ code: 'STATE_INVALID' });
  secrets.hasMineruKey.mockRejectedValueOnce(new Error('读取失败'));
  await expect(service.mineruKeyStatus()).rejects.toMatchObject({ code: 'LLM_AUTH_FAILED' });
});

test('空 Key 不触碰本地凭据；端口失败映射为 LLM_AUTH_FAILED', async () => {
  const secrets = store();
  const service = createSettingsService({ secrets });

  await expect(service.saveLlmKey('   ')).rejects.toMatchObject({ code: 'STATE_INVALID' });
  expect(secrets.setLlmKey).not.toHaveBeenCalled();

  secrets.hasLlmKey.mockRejectedValueOnce(new Error('denied'));
  await expect(service.llmKeyStatus()).rejects.toMatchObject({
    code: 'LLM_AUTH_FAILED',
    message: 'denied',
  });
  secrets.setLlmKey.mockRejectedValueOnce({ code: 'LLM_AUTH_FAILED', message: '写入失败' });
  await expect(service.saveLlmKey('sk-test')).rejects.toMatchObject({
    code: 'LLM_AUTH_FAILED',
    message: '写入失败',
  });
  secrets.clearLlmKey.mockRejectedValueOnce(new Error('删除失败'));
  await expect(service.clearLlmKey()).rejects.toMatchObject({ code: 'LLM_AUTH_FAILED' });
});

test('配置文件读写经 SettingsService 透传；缺失适配器与适配器失败映射为 CONFIG_INVALID', async () => {
  const config: AppConfigStore = {
    load: vi.fn(async () => CONFIG),
    save: vi.fn(async (values) => ({ ...values, ragUrl: 'http://127.0.0.1:7010' })),
  };
  const service = createSettingsService({ secrets: store(), config });

  await expect(service.loadConfig()).resolves.toEqual(CONFIG);
  await expect(service.saveConfig(CONFIG)).resolves.toMatchObject({
    ragUrl: 'http://127.0.0.1:7010',
  });

  const bare = createSettingsService({ secrets: store() });
  await expect(bare.loadConfig()).rejects.toMatchObject({ code: 'CONFIG_INVALID' });
  await expect(bare.saveConfig(CONFIG)).rejects.toMatchObject({ code: 'CONFIG_INVALID' });

  vi.mocked(config.load).mockRejectedValueOnce(new Error('配置文件损坏'));
  await expect(service.loadConfig()).rejects.toMatchObject({
    code: 'CONFIG_INVALID',
    message: '配置文件损坏',
  });
  vi.mocked(config.save).mockRejectedValueOnce({ code: 'CONFIG_INVALID', message: '校验失败' });
  await expect(service.saveConfig(CONFIG)).rejects.toMatchObject({
    code: 'CONFIG_INVALID',
    message: '校验失败',
  });
});

test('listLlmModels 透传模型列表，失败映射为 LLM_UNAVAILABLE', async () => {
  const service = createSettingsService({
    secrets: store(),
    llmModels: async () => ['m1', 'm2'],
  });
  await expect(service.listLlmModels?.()).resolves.toEqual(['m1', 'm2']);

  const failing = createSettingsService({
    secrets: store(),
    llmModels: async () => {
      throw new Error('oMLX 返回 404');
    },
  });
  await expect(failing.listLlmModels?.()).rejects.toMatchObject({
    code: 'LLM_UNAVAILABLE',
    message: 'oMLX 返回 404',
  });
  const bare = createSettingsService({ secrets: store() });
  expect(bare.listLlmModels).toBeUndefined();
});

test('图像与语音 Key 走同一套端口：状态/保存/清除互不串扰', async () => {
  const secrets = store({
    hasImageKey: vi.fn(async () => true),
    hasTtsKey: vi.fn(async () => true),
    hasSttKey: vi.fn(async () => true),
  });
  const service = createSettingsService({ secrets });

  await expect(service.imageKeyStatus()).resolves.toBe('configured');
  await expect(service.ttsKeyStatus()).resolves.toBe('configured');
  await expect(service.sttKeyStatus()).resolves.toBe('configured');
  await service.saveImageKey('  img-key  ');
  await service.saveTtsKey('  tts-key  ');
  await service.saveSttKey('  stt-key  ');
  expect(secrets.setImageKey).toHaveBeenCalledWith('img-key');
  expect(secrets.setTtsKey).toHaveBeenCalledWith('tts-key');
  expect(secrets.setSttKey).toHaveBeenCalledWith('stt-key');
  expect(secrets.setLlmKey).not.toHaveBeenCalled();
  await service.clearImageKey();
  await service.clearTtsKey();
  await service.clearSttKey();
  expect(secrets.clearImageKey).toHaveBeenCalledTimes(1);
  expect(secrets.clearTtsKey).toHaveBeenCalledTimes(1);
  expect(secrets.clearSttKey).toHaveBeenCalledTimes(1);

  await expect(service.saveImageKey(' ')).rejects.toMatchObject({ code: 'STATE_INVALID' });
  secrets.hasTtsKey.mockRejectedValueOnce(new Error('钥匙串拒绝'));
  await expect(service.ttsKeyStatus()).rejects.toMatchObject({ code: 'LLM_AUTH_FAILED' });
});

test('saveConfig 成功后回调 onConfigSaved 同步运行态；保存失败不回调', async () => {
  const saved: AppConfigValues[] = [];
  const config: AppConfigStore = {
    load: vi.fn(async () => CONFIG),
    save: vi.fn(async (values) => ({ ...values, llmUrl: 'http://127.0.0.1:8123' })),
  };
  const service = createSettingsService({
    secrets: store(),
    config,
    onConfigSaved: (values) => saved.push(values),
  });

  await service.saveConfig(CONFIG);
  expect(saved).toHaveLength(1);
  expect(saved[0]?.llmUrl).toBe('http://127.0.0.1:8123');

  vi.mocked(config.save).mockRejectedValueOnce(new Error('写入失败'));
  await expect(service.saveConfig(CONFIG)).rejects.toMatchObject({ code: 'CONFIG_INVALID' });
  expect(saved).toHaveLength(1);
});
