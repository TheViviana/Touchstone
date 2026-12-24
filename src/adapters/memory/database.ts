import type { DatabaseMaintenance, NoteRepository } from '@ports';

/** 浏览器预览/测试：没有 SQLite，按内存仓储的笔记数返回重建结果（ADR 0035）。 */
export function createMemoryDatabaseMaintenance(
  repository: Pick<NoteRepository, 'list'>,
): DatabaseMaintenance {
  return {
    async rebuildFromMarkdown() {
      const notes = await repository.list();
      return { notes: notes.length, versions: notes.length, skipped: [] };
    },
  };
}
