import { expect, test, vi } from 'vitest';
import type { MaintenanceHealth, RagMaintenance, RebuildInput } from '@ports';
import { createRagAdminService } from './rag-admin-service';

const REBUILD: RebuildInput = {
  docsDir: '/tmp/ws/custom-documents',
  outFile: '/tmp/ws/.touchstone/rag/index.json',
  manifestFile: '/tmp/ws/.touchstone/rag/index.json.manifest.json',
  timeoutMs: 180_000,
};

test('RAG 维护服务透传健康检查、重载与重建结果', async () => {
  const health: MaintenanceHealth = {
    chunks: 8,
    drift: false,
    chunksFileFp: 'fp-disk',
    loadedFp: 'fp-loaded',
  };
  const maintenance: RagMaintenance = {
    health: vi.fn(async () => health),
    reload: vi.fn(async () => ({ reloaded: true, loadedFp: 'fp-loaded' })),
    rebuild: vi.fn(async () => ({ exitCode: 0, stdout: 'ok', stderr: '' })),
    docs: vi.fn(async () => []),
  };
  const service = createRagAdminService({ maintenance, rebuild: REBUILD });

  await expect(service.health()).resolves.toEqual(health);
  await expect(service.reload()).resolves.toEqual({ loadedFp: 'fp-loaded' });
  await expect(service.rebuild()).resolves.toEqual({ exitCode: 0 });
  expect(maintenance.rebuild).toHaveBeenCalledWith(REBUILD);
});

test('重建摘要来自适配器翻译结果，设置页不再解析进程 stdout', async () => {
  const maintenance: RagMaintenance = {
    health: vi.fn(),
    reload: vi.fn(),
    rebuild: vi.fn(async () => ({
      exitCode: 0,
      stdout: '不是 JSON 也照样能显示摘要',
      stderr: '',
      summary: { chunks: 12, dim: 4, rebuiltDocs: 2, fullRebuild: false },
    })),
    docs: vi.fn(async () => []),
  };
  const service = createRagAdminService({ maintenance, rebuild: REBUILD });

  await expect(service.rebuild()).resolves.toEqual({
    exitCode: 0,
    chunks: 12,
    dim: 4,
    rebuiltDocs: 2,
    fullRebuild: false,
  });
});

test('重建退出码非零时保持发布链路同样的失败口径', async () => {
  const maintenance: RagMaintenance = {
    health: vi.fn(),
    reload: vi.fn(),
    rebuild: vi.fn(async () => ({ exitCode: 2, stdout: '', stderr: '重建失败' })),
    docs: vi.fn(async () => []),
  };
  const service = createRagAdminService({ maintenance, rebuild: REBUILD });
  await expect(service.rebuild()).rejects.toMatchObject({
    message: expect.stringContaining('重建'),
  });
});
