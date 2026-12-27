import type { ModuleStatus } from '@services';
import { expect, test } from 'vitest';
import { settle, toBannerError, moduleSummary } from './diagnostics-utils';

test('settle 同时收敛成功、失败与同步返回值', async () => {
  await expect(settle(Promise.resolve(3))).resolves.toEqual({ ok: true, value: 3 });
  await expect(settle(5)).resolves.toEqual({ ok: true, value: 5 });
  const failure = await settle(Promise.reject(new Error('坏了')));
  expect(failure.ok).toBe(false);
});

test('toBannerError 映射错误码并保留原始详情', () => {
  expect(toBannerError(Object.assign(new Error('磁盘满'), { code: 'DISK_FULL' }))).toEqual({
    code: 'DISK_FULL',
    detail: '磁盘满',
  });
  expect(toBannerError('字符串错误')).toEqual({ code: 'STATE_INVALID', detail: '字符串错误' });
});

test('moduleSummary 按启用/禁用与已知未知类型格式化', () => {
  const enabled: ModuleStatus = {
    id: 'm1',
    name: 'PDF',
    kind: 'importer',
    entry: 'importers/pdf',
    enabled: true,
  };
  expect(moduleSummary(enabled)).toBe('PDF（导入器）· 启用');
  const disabled: ModuleStatus = {
    id: 'm2',
    name: 'MinerU',
    kind: 'custom-kind',
    entry: 'custom/entry',
    enabled: false,
  };
  expect(moduleSummary(disabled)).toBe('MinerU（custom-kind）· 禁用：未知原因');
  expect(moduleSummary({ ...disabled, enabled: false, reason: '缺少密钥' })).toContain('缺少密钥');
});
