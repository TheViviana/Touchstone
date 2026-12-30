import { TouchstoneError } from '@kernel';
import type { Note } from '@kernel';
import { expect, test } from 'vitest';
import { checkPublishReady, createPublishPreflight, withPublishLock } from './publish-preflight';
import { createMemoryPublishLock } from '../adapters/memory/publish-lock';

const HEALTH = { chunks: 3, drift: false, chunksFileFp: 'fp', loadedFp: 'fp' };

test('预检通过时返回 /health，并先健康后探活', async () => {
  const calls: string[] = [];
  await expect(
    checkPublishReady({
      bridge: {
        async health() {
          calls.push('health');
          return HEALTH;
        },
      },
      llm: {
        async probe() {
          calls.push('llm');
        },
      },
    }),
  ).resolves.toEqual(HEALTH);
  expect(calls).toEqual(['health', 'llm']);
});

test('桥不可达映射为 RAG_PUBLISH_FAILED，不进入 oMLX 探活', async () => {
  let probed = false;
  await expect(
    checkPublishReady({
      bridge: {
        async health() {
          throw new TouchstoneError('RAG_UNAVAILABLE', '无法连接 RAG');
        },
      },
      llm: {
        async probe() {
          probed = true;
        },
      },
    }),
  ).rejects.toMatchObject({ code: 'RAG_PUBLISH_FAILED' });
  expect(probed).toBe(false);
});

test('oMLX 不可达映射为 RAG_PUBLISH_FAILED 且 cause=LLM_UNAVAILABLE', async () => {
  const error = await checkPublishReady({
    bridge: {
      async health() {
        return HEALTH;
      },
    },
    llm: {
      async probe() {
        throw new TouchstoneError('LLM_UNAVAILABLE', '无法连接 oMLX');
      },
    },
  }).catch((thrown: unknown) => thrown);

  expect(error).toMatchObject({ code: 'RAG_PUBLISH_FAILED', cause: 'LLM_UNAVAILABLE' });
});

test('oMLX 鉴权失败原样抛 LLM_AUTH_FAILED', async () => {
  await expect(
    checkPublishReady({
      bridge: {
        async health() {
          return HEALTH;
        },
      },
      llm: {
        async probe() {
          throw new TouchstoneError('LLM_AUTH_FAILED', 'oMLX 鉴权失败');
        },
      },
    }),
  ).rejects.toMatchObject({ code: 'LLM_AUTH_FAILED' });
});

test('createPublishPreflight 产出可注入发布服务的无参函数', async () => {
  let probed = 0;
  const preflight = createPublishPreflight({
    bridge: {
      async health() {
        return HEALTH;
      },
    },
    llm: {
      async probe() {
        probed += 1;
      },
    },
  });

  await expect(preflight({} as Note)).resolves.toBeUndefined();
  expect(probed).toBe(1);
});

test('withPublishLock 先取锁再执行，异常也会释放', async () => {
  const lock = createMemoryPublishLock();
  await expect(
    withPublishLock(lock, async () => {
      throw new TouchstoneError('RAG_PUBLISH_FAILED', 'boom');
    }),
  ).rejects.toMatchObject({ code: 'RAG_PUBLISH_FAILED' });

  // 锁已释放，可再次获取。
  await expect(withPublishLock(lock, async () => 'ok')).resolves.toBe('ok');
});

test('withPublishLock 释放失败不覆盖业务异常', async () => {
  const lock = {
    async acquire() {
      return {
        async release() {
          throw new Error('释放锁失败');
        },
      };
    },
  };

  await expect(
    withPublishLock(lock, async () => {
      throw new TouchstoneError('RAG_PUBLISH_FAILED', '原始发布失败');
    }),
  ).rejects.toMatchObject({ code: 'RAG_PUBLISH_FAILED', message: '原始发布失败' });
});

test('withPublishLock 成功时释放失败会如实上抛', async () => {
  const lock = {
    async acquire() {
      return {
        async release() {
          throw new Error('释放锁失败');
        },
      };
    },
  };

  await expect(withPublishLock(lock, async () => 'ok')).rejects.toThrow('释放锁失败');
});

test('English：预检失败文案随 locale 输出', async () => {
  const bridgeError = await checkPublishReady(
    {
      bridge: {
        async health() {
          throw new TouchstoneError('RAG_UNAVAILABLE', 'down');
        },
      },
      llm: {
        async probe() {},
      },
    },
    'en',
  ).catch((thrown: unknown) => thrown);
  expect(bridgeError).toMatchObject({
    code: 'RAG_PUBLISH_FAILED',
    message: 'The RAG bridge is unavailable; publishing was aborted',
  });

  const llmError = await checkPublishReady(
    {
      bridge: {
        async health() {
          return HEALTH;
        },
      },
      llm: {
        async probe() {
          throw new TouchstoneError('LLM_UNAVAILABLE', 'down');
        },
      },
    },
    'en',
  ).catch((thrown: unknown) => thrown);
  expect(llmError).toMatchObject({
    code: 'RAG_PUBLISH_FAILED',
    message: 'oMLX is unavailable; publishing was aborted',
    cause: 'LLM_UNAVAILABLE',
  });
});
