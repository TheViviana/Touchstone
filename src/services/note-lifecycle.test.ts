import { createMemoryImportStore, createMemoryNoteRepository } from '@adapters';
import { docIdFor } from '@kernel';
import type { Note } from '@kernel';
import { expect, test, vi } from 'vitest';
import { createNoteLifecycle } from './note-lifecycle';

const clock = { now: () => '2026-12-20T00:00:00.000Z' };

function sample(id: string, body = '# 标题\n\n正文'): Note {
  return {
    id,
    title: id,
    status: 'draft',
    verdict: 'open',
    tags: [],
    source: {
      kind: 'markdown',
      path: 'inbox/originals/a.md',
      sha256: 'a',
      importedAt: clock.now(),
    },
    cleaning: { mode: 'fidelity', report: '', coverage: 1 },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: clock.now(),
    updatedAt: clock.now(),
    body,
  };
}

test('删除清理依次移除 RAG 记录、导入残留与概念解释，并把其他笔记正文传给附件判断', async () => {
  const repository = createMemoryNoteRepository(
    [sample('n1', '![图](attachments/a.png)'), sample('n2', '![图](attachments/a.png)')],
    clock,
  );
  const importStore = createMemoryImportStore();
  await importStore.writeCoverage({
    noteId: 'n1',
    mode: 'fidelity',
    origin: 'import',
    source: {
      chars: 1,
      headings: 0,
      links: 0,
      images: 0,
      tables: 0,
      tableRows: 0,
      tableCells: 0,
      footnotes: 0,
    },
    output: {
      chars: 1,
      headings: 0,
      links: 0,
      images: 0,
      tables: 0,
      tableRows: 0,
      tableCells: 0,
      footnotes: 0,
    },
    ratios: {
      chars: 1,
      headings: 1,
      links: 1,
      images: 1,
      tables: 1,
      tableRows: 1,
      tableCells: 1,
      footnotes: 1,
    },
    unmeasured: [],
    acknowledged: [],
    limitations: [],
    removedBlocks: [],
    warnings: [],
    verdict: 'pass',
  });
  const purgeSpy = vi.spyOn(importStore, 'purgeNote');
  const publisher = { purge: vi.fn(async () => undefined) };
  const concepts = { remove: vi.fn(async () => undefined) };
  const syncIndex = vi.fn(async () => undefined);
  const lifecycle = createNoteLifecycle({
    repository,
    importStore,
    concepts,
    publisher,
    syncIndex,
  });

  await lifecycle.purge(sample('n1', '![图](attachments/a.png)'));

  expect(publisher.purge).toHaveBeenCalledWith(docIdFor('n1'));
  expect(publisher.purge.mock.invocationCallOrder[0]!).toBeLessThan(
    syncIndex.mock.invocationCallOrder[0]!,
  );
  expect(syncIndex.mock.invocationCallOrder[0]!).toBeLessThan(
    purgeSpy.mock.invocationCallOrder[0]!,
  );
  expect(concepts.remove).toHaveBeenCalledWith('n1');
  expect(await importStore.readCoverage('n1')).toBeNull();
  expect(purgeSpy).toHaveBeenCalledWith({
    note: expect.objectContaining({ id: 'n1' }),
    otherBodies: ['![图](attachments/a.png)'],
  });
});

test('仓库列表失败、概念清理失败都不阻断删除清理', async () => {
  const repository = createMemoryNoteRepository([sample('n1')], clock);
  const list = vi.spyOn(repository, 'list').mockRejectedValueOnce(new Error('磁盘只读'));
  const read = vi.spyOn(repository, 'read').mockRejectedValue(new Error('损坏'));
  const importStore = createMemoryImportStore();
  const purgeNote = vi.spyOn(importStore, 'purgeNote').mockResolvedValue(undefined);
  const publisher = { purge: vi.fn(async () => undefined) };
  const concepts = { remove: vi.fn(async () => Promise.reject(new Error('写失败'))) };
  const lifecycle = createNoteLifecycle({ repository, importStore, concepts, publisher });

  await expect(lifecycle.purge(sample('n1'))).resolves.toBeUndefined();
  expect(purgeNote).toHaveBeenCalledWith({
    note: expect.objectContaining({ id: 'n1' }),
    otherBodies: [],
  });
  expect(publisher.purge).toHaveBeenCalledTimes(1);
  list.mockRestore();
  read.mockRestore();
});

test('其他笔记正文读取失败时继续清理其余笔记', async () => {
  const repository = createMemoryNoteRepository([sample('n1'), sample('n2'), sample('n3')], clock);
  const originalRead = repository.read.bind(repository);
  vi.spyOn(repository, 'read').mockImplementation(async (id) => {
    if (id === 'n2') throw new Error('损坏');
    return originalRead(id);
  });
  const importStore = createMemoryImportStore();
  const purgeNote = vi.spyOn(importStore, 'purgeNote').mockResolvedValue(undefined);
  const lifecycle = createNoteLifecycle({ repository, importStore });

  await lifecycle.purge(sample('n1'));

  expect(purgeNote).toHaveBeenCalledWith({
    note: expect.objectContaining({ id: 'n1' }),
    otherBodies: ['# 标题\n\n正文'],
  });
});

test('同步生成的笔记携带 rag.docId 时，删除会同时清理其知识库文档与发布记录', async () => {
  const repository = createMemoryNoteRepository([sample('n1')], clock);
  const imported = sample('n1');
  imported.rag.docId = 'kb-linked';
  const importStore = createMemoryImportStore();
  const publisher = { purge: vi.fn(async () => undefined) };
  const syncIndex = vi.fn(async () => undefined);
  const lifecycle = createNoteLifecycle({ repository, importStore, publisher, syncIndex });

  await lifecycle.purge(imported);

  expect(publisher.purge).toHaveBeenCalledWith(docIdFor('n1'));
  expect(publisher.purge).toHaveBeenCalledWith('kb-linked');
  expect(syncIndex).toHaveBeenCalledTimes(1);
});

test('删除会按发布记录归属清理历史文档（frontmatter 未写 docId 也能清干净）', async () => {
  const repository = createMemoryNoteRepository([sample('n1')], clock);
  const importStore = createMemoryImportStore();
  const publisher = {
    purge: vi.fn(async () => undefined),
    list: vi.fn(async () => [{ docId: 'kb-history', noteId: 'n1' }]),
  };
  const lifecycle = createNoteLifecycle({ repository, importStore, publisher });

  await lifecycle.purge(sample('n1'));

  expect(publisher.purge).toHaveBeenCalledWith('kb-history');

  const failing = {
    purge: vi.fn(async () => undefined),
    list: vi.fn(async () => Promise.reject(new Error('记录损坏'))),
  };
  const resilient = createNoteLifecycle({ repository, importStore, publisher: failing });
  await resilient.purge(sample('n1'));
  expect(failing.purge).toHaveBeenCalledWith(docIdFor('n1'));
});

test('索引同步失败会抛出并阻止后续清理，避免笔记已删但索引仍残留', async () => {
  const repository = createMemoryNoteRepository([sample('n1')], clock);
  const importStore = createMemoryImportStore();
  const purgeNote = vi.spyOn(importStore, 'purgeNote');
  const publisher = { purge: vi.fn(async () => undefined) };
  const syncIndex = vi.fn(async () => Promise.reject(new Error('索引重建失败')));
  const lifecycle = createNoteLifecycle({ repository, importStore, publisher, syncIndex });

  await expect(lifecycle.purge(sample('n1'))).rejects.toThrow('索引重建失败');
  expect(publisher.purge).toHaveBeenCalledTimes(1);
  expect(syncIndex).toHaveBeenCalledTimes(1);
  expect(purgeNote).not.toHaveBeenCalled();
});

test('删除清理同步移除结论记录；清理失败会抛出以便中止删除并重试', async () => {
  const repository = createMemoryNoteRepository([sample('n1')], clock);
  const importStore = createMemoryImportStore();
  const verdictRecords = { remove: vi.fn(async () => true) };
  const lifecycle = createNoteLifecycle({ repository, importStore, verdictRecords });
  await lifecycle.purge(sample('n1'));
  expect(verdictRecords.remove).toHaveBeenCalledWith('n1');

  const failing = { remove: vi.fn(async () => Promise.reject(new Error('磁盘只读'))) };
  const abortLifecycle = createNoteLifecycle({
    repository,
    importStore,
    verdictRecords: failing,
  });
  await expect(abortLifecycle.purge(sample('n1'))).rejects.toThrow('磁盘只读');
});
