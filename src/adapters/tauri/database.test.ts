import { expect, test, vi } from 'vitest';
import { createTauriDatabaseMaintenance } from './database';

test('调用 db_rebuild_from_markdown 并返回校验后的重建结果', async () => {
  const invoke = vi.fn(async () => ({
    notes: 4,
    versions: 4,
    skipped: [{ path: 'library/bad.md', reason: '笔记缺少 frontmatter' }],
  }));
  const maintenance = createTauriDatabaseMaintenance(invoke);
  await expect(maintenance.rebuildFromMarkdown()).resolves.toEqual({
    notes: 4,
    versions: 4,
    skipped: [{ path: 'library/bad.md', reason: '笔记缺少 frontmatter' }],
  });
  expect(invoke).toHaveBeenCalledWith('db_rebuild_from_markdown');
});

test('返回结构非法或 IPC 拒绝时映射为 STATE_INVALID', async () => {
  const malformed = createTauriDatabaseMaintenance(vi.fn(async () => ({ notes: 'x' })));
  await expect(malformed.rebuildFromMarkdown()).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: '数据库重建结果格式非法',
  });

  const nullResult = createTauriDatabaseMaintenance(vi.fn(async () => null));
  await expect(nullResult.rebuildFromMarkdown()).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });

  const rejected = createTauriDatabaseMaintenance(
    vi.fn(async () => {
      throw { code: 'WORKSPACE_INVALID', message: '磁盘只读' };
    }),
  );
  await expect(rejected.rebuildFromMarkdown()).rejects.toMatchObject({
    code: 'WORKSPACE_INVALID',
    message: '磁盘只读',
  });
});
