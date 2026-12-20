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
  | 'CANCELLED';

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
