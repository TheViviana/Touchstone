import { TouchstoneError, translate } from '@kernel';
import type { MessageKey } from '@kernel';
import { expect, test } from 'vitest';
import { errorDisplay } from './error-display';

const tZh = (key: MessageKey) => translate('zh-Hans', key);
const tEn = (key: MessageKey) => translate('en', key);
const FALLBACK = 'common.configForm.loadFailed' as const;

test('已知错误码：主文案取人话说明，detail 保留原始 message', () => {
  const result = errorDisplay(
    new TouchstoneError('DISK_FULL', '写入 /tmp/demo 失败'),
    tZh,
    FALLBACK,
  );
  expect(result).toEqual({
    code: 'DISK_FULL',
    message: '磁盘空间不足',
    detail: '写入 /tmp/demo 失败',
  });
});

test('已知错误码：原始 message 与主文案相同时省略 detail', () => {
  expect(errorDisplay(new TouchstoneError('DISK_FULL', '磁盘空间不足'), tZh, FALLBACK)).toEqual({
    code: 'DISK_FULL',
    message: '磁盘空间不足',
  });
});

test('未知错误码与普通 Error：主文案取 fallbackKey，原始 message 进 detail', () => {
  const unknownCode = Object.assign(new Error('未知服务错误'), { code: 'SOMETHING_NEW' });
  expect(errorDisplay(unknownCode, tZh, FALLBACK)).toEqual({
    message: '读取配置失败',
    detail: '未知服务错误',
  });

  expect(errorDisplay(new Error('连接超时'), tZh, FALLBACK)).toEqual({
    message: '读取配置失败',
    detail: '连接超时',
  });

  expect(errorDisplay('连接被拒绝', tZh, FALLBACK)).toEqual({
    message: '读取配置失败',
    detail: '连接被拒绝',
  });
});

test('没有原始 message 时省略 detail', () => {
  expect(errorDisplay(new Error(''), tZh, FALLBACK)).toEqual({ message: '读取配置失败' });
  expect(errorDisplay(new Error('   '), tZh, FALLBACK)).toEqual({ message: '读取配置失败' });
  expect(errorDisplay('', tZh, FALLBACK)).toEqual({ message: '读取配置失败' });
});

test('英文 locale：主文案为英文且不含原始中文 message，detail 保留原值', () => {
  const known = errorDisplay(
    new TouchstoneError('FILE_READ_ONLY', '磁盘只读，写入被拒'),
    tEn,
    FALLBACK,
    'en',
  );
  expect(known).toEqual({
    code: 'FILE_READ_ONLY',
    message: 'The file or directory is read-only.',
    detail: '磁盘只读，写入被拒',
  });
  expect(known.message).not.toMatch(/[\u4e00-\u9fff]/);

  const unknown = errorDisplay(new Error('连接被拒绝'), tEn, FALLBACK, 'en');
  expect(unknown).toEqual({
    message: 'Failed to load configuration',
    detail: '连接被拒绝',
  });
  expect(unknown.message).not.toMatch(/[\u4e00-\u9fff]/);
});
