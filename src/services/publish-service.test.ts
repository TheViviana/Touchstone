import type { Note } from '@kernel';
import { createPublishIdentity } from '@kernel';
import type { PublishStorage } from '@ports';
import { expect, test } from 'vitest';
import { createAnythingLlmPublisher } from '../adapters/publishers/anythingllm';
import { createPublishService } from './publish-service';

const clock = { now: () => '2026-12-20T10:05:00' };

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-01J8',
    title: '备份策略',
    status: 'reviewed',
    verdict: 'open',
    tags: ['方法'],
    source: { kind: 'manual', path: '', sha256: '', importedAt: '2026-12-20T09:59:00+08:00' },
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: '2026-12-20T09:59:00+08:00',
    updatedAt: '2026-12-20T10:04:00+08:00',
    body: '# 备份策略\n\nBackup weekly.\n',
    ...overrides,
  };
}

interface MemoryEntry {
  text: string;
  mtime: number;
}

interface MemoryStorage extends PublishStorage {
  readonly files: Map<string, MemoryEntry>;
  guard: ((from: string, to: string) => void) | null;
  text(path: string): string | undefined;
}

function createMemoryStorage(): MemoryStorage {
  let tick = 0;
  const files = new Map<string, MemoryEntry>();
  const storage: MemoryStorage = {
    files,
    guard: null,
    text: (path) => files.get(path)?.text,

    async read(path) {
      return files.get(path)?.text ?? null;
    },

    async writeTemp(path, contents) {
      const temp = `${path}.tmp-${(tick += 1)}`;
      files.set(temp, { text: contents, mtime: tick });
      return temp;
    },

    async rename(from, to) {
      storage.guard?.(from, to);
      const entry = files.get(from);
      if (!entry) throw new Error(`临时文件不存在：${from}`);
      files.delete(from);
      files.set(to, { text: entry.text, mtime: (tick += 1) });
    },

    async remove(path) {
      files.delete(path);
    },

    async list(dir) {
      return [...files.keys()]
        .filter((path) => path.startsWith(`${dir}/`))
        .map((path) => path.slice(dir.length + 1))
        .sort();
    },
  };
  return storage;
}

function setup() {
  const storage = createMemoryStorage();
  const publisher = createAnythingLlmPublisher({ storage, clock });
  const service = createPublishService({ publisher, log: publisher });
  return { storage, publisher, service };
}

test('正文由 A 改为 B 后 docId 与 docPath 不变、contentHash 变化、文档仍只有一个', async () => {
  const { storage, service } = setup();

  const first = await service.publish(note({ body: 'A' }));
  const second = await service.publish(note({ body: 'B' }));

  expect(second.docId).toBe(first.docId);
  expect(second.docPath).toBe(first.docPath);
  expect(second.contentHash).not.toBe(first.contentHash);
  expect(await storage.list('custom-documents')).toHaveLength(1);
});

test('改名重发保留旧标题映射，lookupByPublishedTitle 仍解析到同一 noteId', async () => {
  const { publisher, service } = setup();
  const identity = createPublishIdentity(note({ title: '旧标题', tags: [] }));

  await service.publish(note({ title: '旧标题', tags: [] }));
  const republished = await service.publish(
    note({ title: '新标题', tags: [], status: 'published', body: '# 新正文' }),
  );

  const record = await publisher.read(identity.docId);
  expect(record?.previousPublishedTitles).toEqual(['砚/未分类/旧标题.md']);
  expect(record?.publishedTitle).toBe('砚/未分类/新标题.md');
  expect(republished.status).toBe('published');
  expect(await service.lookupByPublishedTitle('砚/未分类/旧标题.md')).toMatchObject({
    noteId: note().id,
  });
  expect(await service.lookupByPublishedTitle('砚/未分类/新标题.md')).toMatchObject({
    noteId: note().id,
  });
});

test('published 笔记正文已改（rag.contentHash 过期）仍可重发，准入不看哈希', async () => {
  const { publisher, service } = setup();
  const stale = note({
    status: 'published',
    body: '# 新正文',
    rag: {
      docId: 'kb-d4d77680',
      publishedTitle: '砚/方法/备份策略.md',
      publishedAt: '2026/12/20 10:05:00',
      contentHash: 'old-hash',
      workspace: 'rag2',
    },
  });

  const record = await service.publish(stale);

  expect(record.contentHash).not.toBe('old-hash');
  expect((await publisher.read(record.docId))?.contentHash).toBe(record.contentHash);
});

test('status 为 cleaned 时发布抛 STATE_INVALID，custom-documents 与 publish-log 零文件', async () => {
  const { storage, service } = setup();

  await expect(service.publish(note({ status: 'cleaned' }))).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
  expect(await storage.list('custom-documents')).toEqual([]);
  expect(await storage.list('.touchstone/publish-log')).toEqual([]);
});

test('status 为 draft 时同样拒绝发布', async () => {
  const { service } = setup();
  await expect(service.publish(note({ status: 'draft' }))).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
});

test('status 为 withdrawn 时同样拒绝发布', async () => {
  const { service } = setup();
  await expect(service.publish(note({ status: 'withdrawn' }))).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
});

test('写入过程中 rename 失败：旧文件字节与 mtime 不变，不留临时文件', async () => {
  const { storage, service } = setup();
  const identity = createPublishIdentity(note());
  const docPath = `custom-documents/${identity.docId}.json`;

  await service.publish(note({ body: '# 旧正文' }));
  const before = storage.files.get(docPath);

  storage.guard = (_from, to) => {
    if (to === docPath) throw new Error('rename failed');
  };
  await expect(service.publish(note({ body: '# 新正文' }))).rejects.toMatchObject({
    code: 'RAG_PUBLISH_FAILED',
  });

  const after = storage.files.get(docPath);
  expect(after?.text).toBe(before?.text);
  expect(after?.mtime).toBe(before?.mtime);
  expect([...storage.files.keys()].filter((path) => path.includes('.tmp-'))).toEqual([]);
});

test('预检不可用时阻断发布且不落任何文件（Task 13 注入位）', async () => {
  const { storage } = setup();
  const publisher = createAnythingLlmPublisher({ storage, clock });
  const service = createPublishService({
    publisher,
    log: publisher,
    preflight: async () => {
      throw Object.assign(new Error('oMLX 不可用'), { code: 'RAG_PUBLISH_FAILED' });
    },
  });

  await expect(service.publish(note())).rejects.toMatchObject({ code: 'RAG_PUBLISH_FAILED' });
  expect(await storage.list('custom-documents')).toEqual([]);
  expect(await storage.list('.touchstone/publish-log')).toEqual([]);
});

test('同一发布标题已被其他笔记占用时拒绝发布，避免同名文档无法撤回或引用错位', async () => {
  const { storage, service } = setup();
  await service.publish(note({ id: 'note-a', title: '重名', tags: ['方法'] }));

  const other = note({ id: 'note-b', title: '重名', tags: ['方法'] });
  await expect(service.publish(other)).rejects.toMatchObject({ code: 'STATE_INVALID' });
  expect((await service.lookupByPublishedTitle('砚/方法/重名.md'))?.noteId).toBe('note-a');

  // 同一篇笔记重发不受影响。
  await expect(
    service.publish(note({ id: 'note-a', title: '重名', tags: ['方法'], status: 'published' })),
  ).resolves.toMatchObject({ noteId: 'note-a' });
  // 对方撤回后，标题释放给新笔记。
  await service.withdraw('note-a');
  await expect(service.publish(other)).resolves.toMatchObject({ noteId: 'note-b' });
  expect(await storage.list('custom-documents')).toHaveLength(1);
});

test('撤回后发布记录状态为 withdrawn，旧标题不再解析到笔记', async () => {
  const { publisher, service } = setup();
  await service.publish(note({ title: '旧标题', tags: [] }));

  const record = await service.withdraw(note().id);

  expect(record.status).toBe('withdrawn');
  expect((await publisher.read(record.docId))?.status).toBe('withdrawn');
  expect(await service.lookupByPublishedTitle('砚/未分类/旧标题.md')).toBeNull();
});

test('没有发布记录时撤回抛 STATE_INVALID', async () => {
  const { service } = setup();
  await expect(service.withdraw('note-missing')).rejects.toMatchObject({ code: 'STATE_INVALID' });
});

test('English：准入拒绝与撤回错误文案随 locale 输出，缺省仍为简体', async () => {
  const { service } = setup();

  await expect(service.publish(note({ status: 'draft' }), 'en')).rejects.toMatchObject({
    message: 'A note with status draft cannot be published; review approval is required first',
  });
  await expect(service.withdraw('note-missing', 'en')).rejects.toMatchObject({
    message: 'No published record to withdraw: note-missing',
  });
  await expect(service.publish(note({ status: 'draft' }))).rejects.toMatchObject({
    message: '状态为 draft 的笔记不能发布，需先审核通过',
  });
});
