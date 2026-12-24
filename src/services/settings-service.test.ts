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
} {
  return {
    hasLlmKey: vi.fn(async () => false),
    setLlmKey: vi.fn(async () => undefined),
    clearLlmKey: vi.fn(async () => undefined),
    hasMineruKey: vi.fn(async () => false),
    setMineruKey: vi.fn(async () => undefined),
    clearMineruKey: vi.fn(async () => undefined),
    ...overrides,
  } as SecretStore & {
    hasLlmKey: ReturnType<typeof vi.fn>;
    setLlmKey: ReturnType<typeof vi.fn>;
    clearLlmKey: ReturnType<typeof vi.fn>;
    hasMineruKey: ReturnType<typeof vi.fn>;
    setMineruKey: ReturnType<typeof vi.fn>;
    clearMineruKey: ReturnType<typeof vi.fn>;
  };
}

const CONFIG: AppConfigValues = {
  workspace: '/tmp/ws',
  ragUrl: 'http://127.0.0.1:8010',
  llmUrl: 'http://127.0.0.1:8000',
  anythingllmUrl: 'http://127.0.0.1:3001',
  ragWorkspace: 'rag2',
  pdfEngine: 'mineru',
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
};

test('Key 规范化：去空白、拒空串/控制字符/超长值', () => {
  expect(normalizeLlmKey('  sk-live\n')).toBe('sk-live');
  expect(() => normalizeLlmKey('   ')).toThrow('API Key 不能为空');
  expect(() => normalizeLlmKey('sk\nkey')).toThrow('API Key 格式不合法');
  expect(() => normalizeLlmKey('a'.repeat(MAX_LLM_KEY_BYTES + 1))).toThrow('API Key 格式不合法');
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
