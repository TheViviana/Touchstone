import { expect, test, vi } from 'vitest';
import type { SecretStore } from '@ports';
import { MAX_LLM_KEY_BYTES, createSettingsService, normalizeLlmKey } from './settings-service';

function store(overrides: Partial<SecretStore> = {}): SecretStore & {
  hasLlmKey: ReturnType<typeof vi.fn>;
  setLlmKey: ReturnType<typeof vi.fn>;
  clearLlmKey: ReturnType<typeof vi.fn>;
} {
  return {
    hasLlmKey: vi.fn(async () => false),
    setLlmKey: vi.fn(async () => undefined),
    clearLlmKey: vi.fn(async () => undefined),
    ...overrides,
  } as SecretStore & {
    hasLlmKey: ReturnType<typeof vi.fn>;
    setLlmKey: ReturnType<typeof vi.fn>;
    clearLlmKey: ReturnType<typeof vi.fn>;
  };
}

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
