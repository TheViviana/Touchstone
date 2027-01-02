import {
  createAnythingLlmPublisher,
  createMemoryImportStore,
  createMemoryNoteRepository,
  createMemoryPublishLock,
  createMemoryPublishStorage,
} from '@adapters';
import { contentHashOf, deriveSyncState, isPendingSync } from '@kernel';
import type { RagMaintenance } from '@ports';
import { expect, test } from 'vitest';
import { createCleanService } from './clean-service';
import { createNoteSyncService } from './note-sync-service';
import { createPublishPipeline } from './publish-pipeline';
import { createWorkspaceStore } from './workspace-store';

interface IndexedDoc {
  docId: string;
  title: string;
  text: string;
}

const clock = { now: () => '2027-01-02T10:00:00.000Z' };

test('常青 Markdown 闭环：新建→审核→发布命中旧事实→编辑待同步→一键更新命中新事实且旧事实消失', async () => {
  const repository = createMemoryNoteRepository([], clock);
  const importStore = createMemoryImportStore();
  const cleaning = createCleanService({ importStore, repository, clock });
  const storage = createMemoryPublishStorage();
  const publisher = createAnythingLlmPublisher({ storage, clock });

  let loaded: IndexedDoc[] = [];
  let staged: IndexedDoc[] = [];
  let failRebuild = false;
  const maintenance: RagMaintenance = {
    async rebuild() {
      if (failRebuild) return { exitCode: 1, stdout: '', stderr: 'embedding failed' };
      staged = [];
      for (const file of await storage.list('custom-documents')) {
        if (!file.endsWith('.json')) continue;
        const raw = await storage.read(`custom-documents/${file}`);
        if (!raw) continue;
        const doc = JSON.parse(raw) as { title: string; pageContent: string };
        staged.push({
          docId: file.replace(/\.json$/, ''),
          title: doc.title,
          text: doc.pageContent,
        });
      }
      return { exitCode: 0, stdout: '', stderr: '' };
    },
    async reload() {
      loaded = staged;
      return { reloaded: true, loadedFp: `fp-${loaded.length}` };
    },
    async health() {
      return {
        chunks: loaded.reduce((sum, doc) => sum + doc.text.length, 0),
        drift: false,
        chunksFileFp: `fp-${staged.length}`,
        loadedFp: `fp-${loaded.length}`,
      };
    },
    async docs() {
      return loaded.map((doc) => ({ title: doc.title, chunks: 1 }));
    },
  };
  const pipeline = createPublishPipeline({
    lock: createMemoryPublishLock(),
    publisher,
    log: publisher,
    storage,
    maintenance,
    rebuild: {
      docsDir: 'custom-documents',
      outFile: 'chunks.jsonl',
      manifestFile: 'chunks.jsonl.manifest.json',
      timeoutMs: 180_000,
    },
    llm: { probe: async () => undefined },
  });

  let seq = 0;
  const store = createWorkspaceStore({
    repository,
    clock,
    ids: { next: (prefix) => `${prefix}-${++seq}` },
    baseline: cleaning,
    publishRecords: () => publisher.list(),
  });
  await store.load();
  await store.create({ title: '常青笔记', body: '# 常青笔记\n\n当前值 42。\n' });
  const noteId = store.getSnapshot().active!.id;
  await cleaning.enterReview(noteId);
  await store.reloadActive();
  const sync = createNoteSyncService({ store, publish: pipeline });

  const ask = () => {
    const text = loaded.map((doc) => doc.text).join('\n');
    const match = /当前值\s*([0-9]+)/.exec(text);
    return match?.[1] ?? null;
  };
  const stateOf = async () => {
    const active = store.getSnapshot().active!;
    const record = (await pipeline.records()).find((item) => item.noteId === noteId) ?? null;
    const hash = await contentHashOf(active.body);
    return deriveSyncState({
      noteStatus: active.status,
      record: record ? { status: record.status, contentHash: record.contentHash } : null,
      currentHash: hash,
    });
  };

  expect(await stateOf()).toBe('pending-review');
  await sync.saveAndPublish(noteId);
  expect(await stateOf()).toBe('synced');
  expect(ask()).toBe('42');

  store.updateBody('# 常青笔记\n\n当前值 99。\n');
  expect(await stateOf()).toBe('stale');
  expect(isPendingSync(await stateOf())).toBe(true);
  expect(ask()).toBe('42');

  await sync.saveAndPublish(noteId);
  expect(await stateOf()).toBe('synced');
  expect(ask()).toBe('99');
  expect(loaded.map((doc) => doc.text).join('\n')).not.toContain('42');

  store.updateBody('# 常青笔记\n\n当前值 777。\n');
  failRebuild = true;
  await expect(sync.saveAndPublish(noteId)).rejects.toMatchObject({ code: 'RAG_PUBLISH_FAILED' });
  expect(store.getSnapshot().dirty).toBe(false);
  expect(ask()).toBe('99');
  expect(loaded.map((doc) => doc.text).join('\n')).not.toContain('777');
  expect(await stateOf()).toBe('stale');

  failRebuild = false;
  await sync.saveAndPublish(noteId);
  expect(await stateOf()).toBe('synced');
  expect(ask()).toBe('777');
});
