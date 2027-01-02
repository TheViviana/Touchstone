import { expect, expectTypeOf, test } from 'vitest';
import {
  isErrorCode,
  isTouchstoneError,
  toTouchstoneError,
  TouchstoneError,
  type ErrorCode,
} from './errors';

type Contract =
  | 'WORKSPACE_INVALID'
  | 'FILE_ESCAPE'
  | 'FILE_TOO_LARGE'
  | 'IMPORT_UNSUPPORTED'
  | 'IMPORT_NO_TEXT'
  | 'IMPORT_PARSE_FAILED'
  | 'OCR_UNAVAILABLE'
  | 'COVERAGE_FAILED'
  | 'STATE_INVALID'
  | 'RAG_UNAVAILABLE'
  | 'RAG_PUBLISH_FAILED'
  | 'RAG_VERIFY_FAILED'
  | 'RAG_ROLLBACK_FAILED'
  | 'LLM_UNAVAILABLE'
  | 'LLM_AUTH_FAILED'
  | 'LLM_STREAM_ABORTED'
  | 'DB_MIGRATION_FAILED'
  | 'CONFIG_INVALID'
  | 'CANCELLED'
  | 'HTTP_TIMEOUT'
  | 'HTTP_ABORTED'
  | 'HTTP_TRANSPORT'
  | 'HTTP_ENDPOINT_REJECTED'
  | 'HTTP_PATH_REJECTED'
  | 'HTTP_REQUEST_TOO_LARGE'
  | 'HTTP_RESPONSE_TOO_LARGE'
  | 'HTTP_REQUEST_INVALID'
  | 'HTTP_CHANNEL_FAILED'
  | 'FILE_NOT_FOUND'
  | 'FILE_READ_ONLY'
  | 'FILE_PLACEHOLDER'
  | 'DISK_FULL'
  | 'DB_BUSY'
  | 'DB_CORRUPT'
  | 'INDEX_NOT_LOADED'
  | 'INDEX_STALE'
  | 'INDEX_DIM_MISMATCH'
  | 'MODEL_UNAVAILABLE'
  | 'NET_UNAUTHORIZED'
  | 'INVALID_INPUT'
  | 'INTERNAL'
  | 'DB_RESTORE_FAILED';

test('ErrorCode 与 Prompt 6.6 契约完全一致', () => {
  expectTypeOf<ErrorCode>().toEqualTypeOf<Contract>();
});

test('保留已有 TouchstoneError', () => {
  const original = new TouchstoneError('FILE_ESCAPE', '越界');
  expect(isTouchstoneError(original)).toBe(true);
  expect(toTouchstoneError(original)).toBe(original);
});

test('映射带 code 的外部错误对象', () => {
  const mapped = toTouchstoneError({ code: 'RAG_UNAVAILABLE', message: '不可用' });
  expect(mapped).toMatchObject({ code: 'RAG_UNAVAILABLE', message: '不可用' });
});

test('透传结构化错误的 detail 与 retryable', () => {
  const mapped = toTouchstoneError({
    code: 'DB_BUSY',
    message: '数据库忙',
    detail: 'database is locked',
    retryable: true,
  });
  expect(mapped).toBeInstanceOf(TouchstoneError);
  expect(mapped.code).toBe('DB_BUSY');
  expect(mapped.detail).toBe('database is locked');
  expect(mapped.retryable).toBe(true);
  expect(isErrorCode('DB_BUSY')).toBe(true);

  const ignored = toTouchstoneError({
    code: 'INVALID_INPUT',
    message: '坏输入',
    detail: 42,
    retryable: 'yes',
  });
  expect(ignored.detail).toBeUndefined();
  expect(ignored.retryable).toBeUndefined();

  const explicit = new TouchstoneError('INTERNAL', '内部', {
    detail: 'trace',
    retryable: false,
  });
  expect(explicit.detail).toBe('trace');
  expect(explicit.retryable).toBe(false);

  const detailOnly = toTouchstoneError({ code: 'INTERNAL', detail: 'only detail' });
  expect(detailOnly.detail).toBe('only detail');
  expect(detailOnly.retryable).toBeUndefined();
  expect(detailOnly.message).toBe('[object Object]');

  const retryOnly = toTouchstoneError({ code: 'DB_BUSY', retryable: true });
  expect(retryOnly.retryable).toBe(true);
  expect(retryOnly.detail).toBeUndefined();
  expect(isErrorCode(42)).toBe(false);
});

test('契约外的 code 回退到指定码', () => {
  const mapped = toTouchstoneError({ code: 'IO_ERROR', message: '磁盘错误' }, 'WORKSPACE_INVALID');
  expect(mapped).toMatchObject({ code: 'WORKSPACE_INVALID', message: '磁盘错误' });
  expect(isErrorCode('IO_ERROR')).toBe(false);
});

test('普通错误使用回退码', () => {
  const mapped = toTouchstoneError(new Error('boom'), 'WORKSPACE_INVALID');
  expect(mapped).toMatchObject({ code: 'WORKSPACE_INVALID', message: 'boom' });
  expect(toTouchstoneError('text').code).toBe('STATE_INVALID');
});
