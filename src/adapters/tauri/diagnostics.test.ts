import { expect, test, vi } from 'vitest';
import { createTauriDiagnosticsExport, createTauriIntegrityCheck } from './diagnostics';

test('调用 diagnostics_export 并返回路径', async () => {
  const invoke = vi.fn(async () => '/tmp/logs/diagnostics-demo.md');
  const port = createTauriDiagnosticsExport(invoke);
  await expect(port.exportBundle()).resolves.toBe('/tmp/logs/diagnostics-demo.md');
  expect(invoke).toHaveBeenCalledWith('diagnostics_export');
});

test('返回非法路径或 IPC 拒绝时映射为错误', async () => {
  const empty = createTauriDiagnosticsExport(vi.fn(async () => '  '));
  await expect(empty.exportBundle()).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: '诊断包导出结果格式非法',
  });
  const nonString = createTauriDiagnosticsExport(vi.fn(async () => 42));
  await expect(nonString.exportBundle()).rejects.toMatchObject({ code: 'STATE_INVALID' });
  const rejected = createTauriDiagnosticsExport(
    vi.fn(async () => {
      throw { code: 'INTERNAL', message: '磁盘已满' };
    }),
  );
  await expect(rejected.exportBundle()).rejects.toMatchObject({
    code: 'INTERNAL',
    message: '磁盘已满',
  });
});

const REPORT = {
  notesInDb: 2,
  filesOnDisk: 2,
  chunksInIndex: 1,
  missingFiles: [],
  unindexedFiles: [],
  staleChunks: [],
  truncated: false,
};

test('调用 integrity_check 并校验报告结构', async () => {
  const invoke = vi.fn(async () => REPORT);
  const port = createTauriIntegrityCheck(invoke);
  await expect(port.check()).resolves.toEqual(REPORT);
  expect(invoke).toHaveBeenCalledWith('integrity_check');
});

test('完整性报告格式非法或 IPC 拒绝时映射为错误', async () => {
  await expect(createTauriIntegrityCheck(vi.fn(async () => 42)).check()).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: '完整性对账结果格式非法',
  });
  await expect(
    createTauriIntegrityCheck(vi.fn(async () => ({ ...REPORT, missingFiles: [1] }))).check(),
  ).rejects.toMatchObject({ code: 'STATE_INVALID' });
  await expect(
    createTauriIntegrityCheck(
      vi.fn(async () => {
        throw { code: 'INTERNAL', message: '数据库被占用' };
      }),
    ).check(),
  ).rejects.toMatchObject({ code: 'INTERNAL', message: '数据库被占用' });
});

test('完整性报告为空值或缺字段时拒绝', async () => {
  await expect(createTauriIntegrityCheck(vi.fn(async () => null)).check()).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
  const partial = { ...REPORT } as Partial<typeof REPORT>;
  delete partial.staleChunks;
  await expect(createTauriIntegrityCheck(vi.fn(async () => partial)).check()).rejects.toMatchObject(
    { code: 'STATE_INVALID', message: '完整性对账结果格式非法' },
  );
});

test('完整性报告布尔与列表字段类型错误时拒绝', async () => {
  await expect(
    createTauriIntegrityCheck(vi.fn(async () => ({ ...REPORT, truncated: 'no' }))).check(),
  ).rejects.toMatchObject({ code: 'STATE_INVALID' });
  await expect(
    createTauriIntegrityCheck(vi.fn(async () => ({ ...REPORT, staleChunks: 'c1' }))).check(),
  ).rejects.toMatchObject({ code: 'STATE_INVALID' });
});
