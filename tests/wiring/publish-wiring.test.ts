import {
  createAnythingLlmPublisher,
  createMemoryNoteRepository,
  createMemoryPublishLock,
  createMemoryPublishStorage,
} from '@adapters';
import type { Note } from '@kernel';
import { docIdFor } from '@kernel';
import type { CitationSource, PublishStorage, RagMaintenance, RebuildInput } from '@ports';
import {
  createAskService,
  createNoteCitationLocator,
  createPublishPipeline,
  createWorkspaceStore,
} from '@services';
import { expect, test } from 'vitest';

/**
 * 装配级契约：按 `src/main.tsx` 的真实组合方式把发布管线、工作台状态仓与问答服务装在一起，
 * 只把外部进程（Tauri / RAG2 / oMLX）换成内存实现。单测各自隔离时都绿、装配漏注入才出问题的
 * 缺陷（如删除时读不到 publish-log）由这一层兜住。
 */

const clock = { now: () => '2026-12-24T09:00:00.000Z' };
const ids = { next: (prefix: string) => `${prefix}-1` };
const TITLE = '砚/未分类/备份策略.md';
const REBUILD: RebuildInput = {
  docsDir: 'custom-documents',
  outFile: 'chunks.jsonl',
  manifestFile: 'chunks.jsonl.manifest.json',
  timeoutMs: 180_000,
};

function sample(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-1',
    title: '备份策略',
    status: 'reviewed',
    verdict: 'open',
    tags: [],
    source: { kind: 'manual', path: '', sha256: '', importedAt: clock.now() },
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: clock.now(),
    updatedAt: clock.now(),
    body: '# 备份策略\n\n每周做一次全量备份，增量每日一次。\n',
    ...overrides,
  };
}

/**
 * 内存版 RAG 维护面：重建即把 `custom-documents/` 里的文档标题收进"索引"，
 * `/docs` 与 `/health` 都读这份索引，因此发布写入与撤回移除会真实反映到问答召回上。
 */
function createFakeMaintenance(storage: PublishStorage) {
  let indexed: string[] = [];
  let failNextRebuild = false;
  const indexedTitles = () => indexed;
  const maintenance: RagMaintenance = {
    async rebuild() {
      const files = await storage.list('custom-documents');
      const titles: string[] = [];
      for (const file of files) {
        if (!file.endsWith('.json')) continue;
        const raw = await storage.read(`custom-documents/${file}`);
        if (!raw) continue;
        titles.push((JSON.parse(raw) as { title: string }).title);
      }
      if (failNextRebuild) {
        failNextRebuild = false;
        return { exitCode: 1, stdout: '', stderr: 'injected rebuild failure' };
      }
      indexed = titles;
      return { exitCode: 0, stdout: 'ok', stderr: '' };
    },
    async reload() {
      return { reloaded: true, loadedFp: 'fp-1' };
    },
    async health() {
      return { chunks: indexed.length, drift: false, chunksFileFp: 'fp-1', loadedFp: 'fp-1' };
    },
    async docs() {
      return indexed.map((title) => ({ title, chunks: 1 }));
    },
  };
  return {
    maintenance,
    indexedTitles,
    failNextRebuild: () => {
      failNextRebuild = true;
    },
  };
}

function assemble(initialNotes: Note[]) {
  const repository = createMemoryNoteRepository(initialNotes, clock);
  const storage = createMemoryPublishStorage();
  const publisher = createAnythingLlmPublisher({ storage, clock });
  const fake = createFakeMaintenance(storage);
  const publish = createPublishPipeline({
    lock: createMemoryPublishLock(),
    publisher,
    log: publisher,
    storage,
    maintenance: fake.maintenance,
    rebuild: REBUILD,
    llm: { probe: async () => undefined },
  });
  // 与 main.tsx 同一份装配：删除时读发布链路同一份 publish-log，并在已发布时先自动撤回。
  const workspace = createWorkspaceStore({
    repository,
    clock,
    ids,
    publishRecords: () => publisher.list(),
    withdraw: async (noteId) => {
      await publish.withdraw(noteId);
    },
  });
  const rag: CitationSource = {
    async ask() {
      return {
        answer: '每周做一次全量备份。',
        citations: fake.indexedTitles().map((doc) => ({
          doc,
          chunk_id: 'c1',
          text: '每周做一次全量备份',
          rr_score: 0.9,
        })),
      };
    },
    async feedback() {},
  };
  const ask = createAskService({
    rag,
    notes: repository,
    locator: createNoteCitationLocator({ notes: repository, log: publisher }),
    clock,
  });
  const docPath = `custom-documents/${docIdFor(initialNotes[0]?.id ?? 'note-1')}.json`;
  return { repository, storage, publisher, publish, workspace, ask, fake, docPath };
}

test('装配级：已发布笔记直接删除会自动撤回发布并移出索引', async () => {
  const { publish, workspace, repository, storage, docPath, fake } = assemble([sample()]);
  await workspace.load();
  await workspace.open('note-1');

  await publish.publish(sample());
  expect((await storage.read(docPath)) ?? '').toContain(TITLE);
  expect(fake.indexedTitles()).toHaveLength(1);

  await expect(workspace.remove('note-1')).resolves.toBe(true);
  expect(workspace.getSnapshot().message).toContain('已撤回发布并删除');
  expect(await repository.list()).toHaveLength(0);
  expect(await storage.read(docPath)).toBeNull();
  expect(fake.indexedTitles()).toEqual([]);
  expect((await publish.records())[0]?.status).toBe('withdrawn');
});

test('装配级：重发失败回滚保持已发布旧版，随后可再次成功发布', async () => {
  const { publish, storage, fake, docPath } = assemble([sample()]);
  await publish.publish(sample());
  fake.failNextRebuild();

  const updated = sample({ body: '# 备份策略\n\n改版：每周一全量，每日增量。\n' });
  await expect(publish.publish(updated)).rejects.toMatchObject({ code: 'RAG_PUBLISH_FAILED' });

  const records = await publish.records();
  expect(records[0]?.status).toBe('published');
  expect((await storage.read(docPath)) ?? '').toContain('每周做一次全量备份');
  expect((await storage.read(docPath)) ?? '').not.toContain('改版');

  await publish.publish(updated);
  expect((await publish.records())[0]?.status).toBe('published');
  expect((await storage.read(docPath)) ?? '').toContain('改版');
});

test('装配级：发布后引用命中笔记，撤回后索引不再召回且引用不再指向笔记', async () => {
  const { publish, ask } = assemble([sample()]);

  await publish.publish(sample());
  const published = await ask.ask('备份怎么做？');
  expect(published.citations).toHaveLength(1);
  expect(published.citations[0]?.noteId).toBe('note-1');
  expect(published.citations[0]?.historical).toBe(false);

  await publish.withdraw('note-1');
  const withdrawn = await ask.ask('备份怎么做？');
  expect(withdrawn.citations).toEqual([]);
});
