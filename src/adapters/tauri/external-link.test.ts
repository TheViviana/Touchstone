import { expect, test, vi } from 'vitest';
import { createTauriExternalOpener } from './external-link';
import type { InvokeFn } from './fs';

test('外链适配器把 URL 原样交给 Rust 系统浏览器命令', async () => {
  const invoke = vi.fn<InvokeFn>(async () => null);
  const open = createTauriExternalOpener(invoke);

  await open('https://example.com/a?b=1');

  expect(invoke).toHaveBeenCalledWith('open_external_url', { url: 'https://example.com/a?b=1' });
});

test('Rust 拒绝不安全外链时换算为领域错误', async () => {
  const invoke = vi.fn<InvokeFn>(async () => {
    throw { code: 'STATE_INVALID', message: '只允许 http/https/mailto' };
  });
  const open = createTauriExternalOpener(invoke);

  await expect(open('javascript:alert(1)')).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: '只允许 http/https/mailto',
  });
});
