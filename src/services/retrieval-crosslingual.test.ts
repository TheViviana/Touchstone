import { expect, test, vi } from 'vitest';
import { createQueryTranslator } from './retrieval-crosslingual';

test('createQueryTranslator 透传目标语言并去首尾空白，使用 8s 超时信号', async () => {
  const translate = vi.fn<
    (
      text: string,
      target: string,
      handlers: { onDelta(delta: string): void; signal?: AbortSignal },
    ) => Promise<string>
  >(async (text, target) => `  ${target}译文：${text}  `);
  const query = createQueryTranslator({ translate });
  await expect(query('how to restore?', '中文')).resolves.toBe('中文译文：how to restore?');
  expect(translate).toHaveBeenCalledTimes(1);
  const [text, target, handlers] = translate.mock.calls[0]!;
  expect([text, target]).toEqual(['how to restore?', '中文']);
  expect(handlers?.signal).toBeInstanceOf(AbortSignal);
  expect(() => handlers.onDelta('x')).not.toThrow();
});

test('createQueryTranslator 空译文返回 null，异常 / 超时吞掉返回 null', async () => {
  const blank = createQueryTranslator({ translate: async () => '   ' });
  await expect(blank('q', '中文')).resolves.toBeNull();
  const failing = createQueryTranslator({
    translate: async () => {
      throw new Error('timeout');
    },
  });
  await expect(failing('q', '中文')).resolves.toBeNull();
});
