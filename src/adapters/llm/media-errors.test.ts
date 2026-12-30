import { TouchstoneError } from '@kernel';
import { expect, test } from 'vitest';
import { assertMediaStatus, mapMediaError, parseModelsPayload } from './media-errors';

test('assertMediaStatus 放行 2xx，其余按状态码映射为明确错误', () => {
  expect(() => assertMediaStatus(200, '图像生成服务', '图像生成')).not.toThrow();
  expect(() => assertMediaStatus(204, '图像生成服务', '图像生成')).not.toThrow();
  for (const [status, text] of [
    [401, 'authentication failed'],
    [403, 'authentication failed'],
    [404, '404'],
    [429, '429'],
    [507, '507'],
    [502, 'temporarily unavailable'],
  ] as const) {
    try {
      assertMediaStatus(status, '语音合成服务', '语音');
      throw new Error('应当抛错');
    } catch (error) {
      expect(error).toBeInstanceOf(TouchstoneError);
      expect((error as TouchstoneError).code).toBe(
        status === 401 || status === 403 ? 'LLM_AUTH_FAILED' : 'LLM_UNAVAILABLE',
      );
      expect((error as Error).message).toContain(text);
    }
  }
  try {
    assertMediaStatus(418, '语音合成服务', '语音');
  } catch (error) {
    expect((error as Error).message).toContain('418');
  }
});

test('mapMediaError 覆盖取消、超时、鉴权、透传与连接失败', () => {
  const controller = new AbortController();
  controller.abort();
  expect(mapMediaError(new Error('x'), '图像', controller.signal).code).toBe('CANCELLED');
  const abort = new Error('aborted');
  abort.name = 'AbortError';
  expect(mapMediaError(abort, '图像').code).toBe('CANCELLED');
  const cancelled = new Error('x');
  cancelled.name = 'CANCELLED';
  expect(mapMediaError(cancelled, '图像').code).toBe('CANCELLED');
  const auth = new Error('bad key');
  auth.name = 'LLM_AUTH_FAILED';
  const mappedAuth = mapMediaError(auth, '图像');
  expect(mappedAuth.code).toBe('LLM_AUTH_FAILED');
  expect(mappedAuth.message).toBe('bad key');
  expect(
    mapMediaError(Object.assign(new Error(''), { name: 'LLM_AUTH_FAILED' }), '图像').message,
  ).toBe('图像 authentication failed');
  const timeout = new Error('request 超时');
  timeout.name = 'HTTP_TIMEOUT';
  expect(mapMediaError(timeout, '语音').message).toContain('request timed out');
  expect(mapMediaError(new Error('boom'), '语音').message).toContain('is unreachable: boom');
  expect(mapMediaError(null, '语音').message).toContain('network error');
  const custom = new TouchstoneError('LLM_UNAVAILABLE', '原样');
  expect(mapMediaError(custom, '语音').message).toBe('原样');
});

test('parseModelsPayload 兼容 data[].id、models[] 与字符串并去重，异常响应报错', () => {
  expect(
    parseModelsPayload('{"data":[{"id":"a"},{"name":"b"}," c ",{"id":""},{"id":"a"}]}', 'L'),
  ).toEqual(['a', 'b', 'c']);
  expect(parseModelsPayload('{"models":["m1",{"id":"m2"},null,3]}', 'L')).toEqual(['m1', 'm2']);
  expect(() => parseModelsPayload('not json', 'L')).toThrow('not valid JSON');
  expect(() => parseModelsPayload('{"x":1}', 'L')).toThrow('without a data field');
  expect(() => parseModelsPayload('null', 'L')).toThrow('without a data field');
});
