import { expect, test } from 'vitest';
import { ERROR_CODES } from './error-codes.generated';
import { describeError } from './error-guidance';

test('每个错误码都有非空人话文案且不直接回显错误码', () => {
  for (const code of ERROR_CODES) {
    const guidance = describeError(code);
    expect(guidance.message.trim().length, code).toBeGreaterThan(0);
    expect(guidance.message, code).not.toBe(code);
  }
});

test('文件/配置/网络类错误给出动作文案', () => {
  expect(describeError('FILE_READ_ONLY')).toEqual({
    message: '文件或目录只读',
    actionLabel: '打开所在文件夹',
  });
  expect(describeError('DISK_FULL')).toEqual({
    message: '磁盘空间不足',
    actionLabel: '清理磁盘后重试',
  });
  expect(describeError('FILE_PLACEHOLDER')).toEqual({
    message: '文件尚未从 iCloud 下载',
    actionLabel: '在访达中下载',
  });
  expect(describeError('CONFIG_INVALID').actionLabel).toBeTruthy();
  expect(describeError('HTTP_TIMEOUT').actionLabel).toBeTruthy();
});
