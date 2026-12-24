import { expect, test } from 'vitest';
import { createMemoryDatabaseMaintenance } from './database';

test('内存适配器按仓储笔记数返回重建结果', async () => {
  const maintenance = createMemoryDatabaseMaintenance({
    list: async () => [
      {
        id: 'note-a',
        title: 'A',
        status: 'reviewed',
        verdict: 'open',
        tags: [],
        source: { kind: 'manual', path: '', sha256: '', importedAt: '2026-12-24T10:00:00+08:00' },
        cleaning: { mode: 'fidelity', report: null, coverage: null },
        rag: {
          docId: null,
          publishedTitle: null,
          publishedAt: null,
          contentHash: null,
          workspace: '',
        },
        createdAt: '2026-12-24T10:00:00+08:00',
        updatedAt: '2026-12-24T10:00:00+08:00',
        body: '# A',
      },
    ],
  });
  await expect(maintenance.rebuildFromMarkdown()).resolves.toEqual({
    notes: 1,
    versions: 1,
    skipped: [],
  });
});
