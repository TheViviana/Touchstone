import { expect, test } from 'vitest';
import { isTouchstoneError, TouchstoneError, toTouchstoneError } from './errors';

test('保留已有 TouchstoneError', () => {
  const original = new TouchstoneError('FILE_ESCAPE', '越界');
  expect(isTouchstoneError(original)).toBe(true);
  expect(toTouchstoneError(original)).toBe(original);
});

test('映射带 code 的外部错误对象', () => {
  const mapped = toTouchstoneError({ code: 'RAG_UNAVAILABLE', message: '不可用' });
  expect(mapped).toMatchObject({ code: 'RAG_UNAVAILABLE', message: '不可用' });
});

test('普通错误使用回退码', () => {
  const mapped = toTouchstoneError(new Error('boom'), 'IO_ERROR');
  expect(mapped).toMatchObject({ code: 'IO_ERROR', message: 'boom' });
  expect(toTouchstoneError('text').code).toBe('INTERNAL');
});
