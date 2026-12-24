import { expect, test, vi } from 'vitest';
import type { InvokeFn } from './fs';
import { createTauriSecretStore } from './secrets';

test('本地密钥适配器只调用状态/写入/清除命令，不读取明文', async () => {
  const calls: Array<{ command: string; args?: Record<string, unknown> }> = [];
  const invoke = vi.fn<InvokeFn>(async (command, args) => {
    calls.push({ command, args });
    return command.endsWith('_status') ? true : null;
  });
  const store = createTauriSecretStore(invoke);

  await expect(store.hasLlmKey()).resolves.toBe(true);
  await store.setLlmKey('sk-test');
  await store.clearLlmKey();
  await expect(store.hasMineruKey()).resolves.toBe(true);
  await store.setMineruKey('mu-test');
  await store.clearMineruKey();

  expect(calls).toEqual([
    { command: 'llm_key_status', args: {} },
    { command: 'llm_key_set', args: { key: 'sk-test' } },
    { command: 'llm_key_clear', args: {} },
    { command: 'mineru_key_status', args: {} },
    { command: 'mineru_key_set', args: { key: 'mu-test' } },
    { command: 'mineru_key_clear', args: {} },
  ]);
});

test('Rust 返回的错误对象原样换算为领域错误', async () => {
  const invoke = vi.fn<InvokeFn>(async () => {
    throw { code: 'LLM_AUTH_FAILED', message: '无法访问本地 API Key 存储（读取）：denied' };
  });
  const store = createTauriSecretStore(invoke);

  await expect(store.hasLlmKey()).rejects.toMatchObject({
    code: 'LLM_AUTH_FAILED',
    message: '无法访问本地 API Key 存储（读取）：denied',
  });
  await expect(store.hasMineruKey()).rejects.toMatchObject({ code: 'LLM_AUTH_FAILED' });
});
