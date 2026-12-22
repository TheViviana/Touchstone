import type { Note } from '@kernel';
import { createPublishIdentity, formatPublishedAt, wordCount } from '@kernel';
import type { PublishStorage } from '@ports';
import { expect, test } from 'vitest';
import {
  PUBLISH_DESCRIPTION,
  PUBLISH_DOC_AUTHOR,
  createAnythingLlmPublisher,
  publishDocument,
} from './anythingllm';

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
  /** 注入 rename 失败：抛错即模拟写盘中断。 */
  guard: ((from: string, to: string) => void) | null;
  text(path: string): string | undefined;
  setText(path: string, text: string): void;
}

function createMemoryStorage(seed: Record<string, string> = {}): MemoryStorage {
  let tick = 0;
  const files = new Map<string, MemoryEntry>(
    Object.entries(seed).map(([path, text]) => [path, { text, mtime: (tick += 1) }]),
  );
  const storage: MemoryStorage = {
    files,
    guard: null,
    text: (path) => files.get(path)?.text,
    setText: (path, text) => {
      files.set(path, { text, mtime: (tick += 1) });
    },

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
  return { storage, publisher };
}

test('publishDocument 按 Prompt.md 6.5 写全十一项字段', async () => {
  const storage = createMemoryStorage();
  const identity = createPublishIdentity(note());
  const path = `custom-documents/${identity.docId}.json`;

  const { document, path: written } = await publishDocument({
    storage,
    path,
    identity,
    note: note(),
    publishedAt: clock.now(),
  });

  expect(written).toBe(path);
  expect(Object.keys(document)).toEqual([
    'id',
    'url',
    'title',
    'docAuthor',
    'description',
    'docSource',
    'chunkSource',
    'published',
    'wordCount',
    'token_count_estimate',
    'pageContent',
  ]);
  expect(document.id).toBe('d4d77680-21cd-532b-8c16-2a542fd884a0');
  expect(document.url).toBe('touchstone://note/note-01J8');
  expect(document.title).toBe('金石/方法/备份策略.md');
  expect(document.docAuthor).toBe(PUBLISH_DOC_AUTHOR);
  expect(document.description).toBe(PUBLISH_DESCRIPTION);
  expect(document.docSource).toBe('touchstone:v1');
  expect(document.chunkSource).toBe('');
  expect(document.published).toBe(formatPublishedAt('2026-12-20T10:05:00'));
  expect(document.wordCount).toBe(wordCount(note().body));
  expect(document.token_count_estimate).toBe(Math.ceil(wordCount(note().body) * 1.4));
  expect(document.pageContent).toBe(note().body);
  expect(JSON.parse(storage.text(path) ?? '{}')).toEqual(document);
});

test('正文变化重复发布：docId 与 docPath 不变，目录里仍只有一个文件', async () => {
  const { storage, publisher } = setup();
  const identity = createPublishIdentity(note());

  const first = await publisher.publish({
    note: note({ body: '# A' }),
    docId: identity.docId,
    title: identity.publishedTitle,
    contentHash: 'h1',
  });
  const second = await publisher.publish({
    note: note({ body: '# B' }),
    docId: identity.docId,
    title: identity.publishedTitle,
    contentHash: 'h2',
  });

  expect(second.docId).toBe(first.docId);
  expect(second.docPath).toBe(first.docPath);
  expect(second.contentHash).toBe('h2');
  expect(await storage.list('custom-documents')).toEqual([`${identity.docId}.json`]);
  expect(storage.text(first.docPath)).toContain('# B');
  expect(await storage.list('.touchstone/publish-log')).toEqual([`${identity.docId}.json`]);
});

test('publish-log 用 camelCase 落下 R3 要求的全部字段', async () => {
  const { storage, publisher } = setup();
  const identity = createPublishIdentity(note());

  await publisher.publish({
    note: note(),
    docId: identity.docId,
    title: identity.publishedTitle,
    contentHash: 'h1',
  });

  const raw = storage.text(`.touchstone/publish-log/${identity.docId}.json`) ?? '';
  const record: Record<string, unknown> = JSON.parse(raw);
  expect(Object.keys(record).sort()).toEqual(
    [
      'noteId',
      'docId',
      'docUuid',
      'docPath',
      'publishedTitle',
      'previousPublishedTitles',
      'contentHash',
      'publishedAt',
      'status',
      'previousDocPath',
    ].sort(),
  );
  expect(record.noteId).toBe('note-01J8');
  expect(record.docId).toBe('kb-d4d77680');
  expect(record.docUuid).toBe('d4d77680-21cd-532b-8c16-2a542fd884a0');
  expect(record.docPath).toBe('custom-documents/kb-d4d77680.json');
  expect(record.publishedTitle).toBe('金石/方法/备份策略.md');
  expect(record.previousPublishedTitles).toEqual([]);
  expect(record.contentHash).toBe('h1');
  expect(record.publishedAt).toBe('2026/12/20 10:05:00');
  expect(record.status).toBe('published');
  expect(record.previousDocPath).toBeNull();
  expect(raw).not.toContain('previous_doc_path');
});

test('rename 失败时旧文件字节与 mtime 不变，不留临时文件', async () => {
  const { storage, publisher } = setup();
  const identity = createPublishIdentity(note());
  const first = await publisher.publish({
    note: note({ body: '# 旧正文' }),
    docId: identity.docId,
    title: identity.publishedTitle,
    contentHash: 'h1',
  });
  const before = storage.files.get(first.docPath);

  storage.guard = (_from, to) => {
    if (to === first.docPath) throw new Error('rename failed');
  };
  await expect(
    publisher.publish({
      note: note({ body: '# 新正文' }),
      docId: identity.docId,
      title: identity.publishedTitle,
      contentHash: 'h2',
    }),
  ).rejects.toMatchObject({ code: 'RAG_PUBLISH_FAILED' });

  const after = storage.files.get(first.docPath);
  expect(after?.text).toBe(before?.text);
  expect(after?.mtime).toBe(before?.mtime);
  expect([...storage.files.keys()].filter((path) => path.includes('.tmp-'))).toEqual([]);
  expect(storage.text(`.touchstone/publish-log/${identity.docId}.json`)).toContain('"h1"');
});

test('publish-log 写入失败时恢复旧文档并报 RAG_PUBLISH_FAILED', async () => {
  const { storage, publisher } = setup();
  const identity = createPublishIdentity(note());
  const logPath = `.touchstone/publish-log/${identity.docId}.json`;
  const first = await publisher.publish({
    note: note({ body: '# 旧正文' }),
    docId: identity.docId,
    title: identity.publishedTitle,
    contentHash: 'h1',
  });

  storage.guard = (_from, to) => {
    if (to === logPath) throw new Error('log rename failed');
  };
  await expect(
    publisher.publish({
      note: note({ body: '# 新正文' }),
      docId: identity.docId,
      title: identity.publishedTitle,
      contentHash: 'h2',
    }),
  ).rejects.toMatchObject({ code: 'RAG_PUBLISH_FAILED' });

  expect(storage.text(first.docPath)).toContain('# 旧正文');
  expect(storage.text(logPath)).toContain('"h1"');
  expect([...storage.files.keys()].filter((path) => path.includes('.tmp-'))).toEqual([]);
});

test('恢复旧文档也失败时报 RAG_ROLLBACK_FAILED，需人工处置', async () => {
  const { storage, publisher } = setup();
  const identity = createPublishIdentity(note());
  const logPath = `.touchstone/publish-log/${identity.docId}.json`;
  const docPath = `custom-documents/${identity.docId}.json`;
  await publisher.publish({
    note: note({ body: '# 旧正文' }),
    docId: identity.docId,
    title: identity.publishedTitle,
    contentHash: 'h1',
  });

  let docRenames = 0;
  storage.guard = (_from, to) => {
    if (to === docPath && (docRenames += 1) > 1) throw new Error('restore failed');
    if (to === logPath) throw new Error('log rename failed');
  };
  await expect(
    publisher.publish({
      note: note({ body: '# 新正文' }),
      docId: identity.docId,
      title: identity.publishedTitle,
      contentHash: 'h2',
    }),
  ).rejects.toMatchObject({ code: 'RAG_ROLLBACK_FAILED' });
});

test('withdraw 把文档移入 trash 并把发布记录状态改写为 withdrawn', async () => {
  const { storage, publisher } = setup();
  const identity = createPublishIdentity(note());
  const record = await publisher.publish({
    note: note(),
    docId: identity.docId,
    title: identity.publishedTitle,
    contentHash: 'h1',
  });

  await publisher.withdraw(record);

  expect(storage.text(record.docPath)).toBeUndefined();
  const moved = [...storage.files.keys()].filter((path) => path.startsWith('.touchstone/trash/'));
  expect(moved).toHaveLength(1);
  expect(moved[0]?.endsWith(`${identity.docId}.json`)).toBe(true);
  expect((await publisher.read(identity.docId))?.status).toBe('withdrawn');
  expect(await publisher.list()).toHaveLength(1);
});

test('withdraw 时文档已不存在报 STATE_INVALID', async () => {
  const { storage, publisher } = setup();
  const identity = createPublishIdentity(note());
  const record = await publisher.publish({
    note: note(),
    docId: identity.docId,
    title: identity.publishedTitle,
    contentHash: 'h1',
  });
  await storage.remove(record.docPath);

  await expect(publisher.withdraw(record)).rejects.toMatchObject({ code: 'STATE_INVALID' });
});

test('publish 拒绝与笔记 ID 不符的 docId，不落任何文件', async () => {
  const { storage, publisher } = setup();

  await expect(
    publisher.publish({
      note: note(),
      docId: 'kb-deadbeef',
      title: '金石/方法/x.md',
      contentHash: 'h1',
    }),
  ).rejects.toMatchObject({ code: 'STATE_INVALID' });
  expect([...storage.files.keys()]).toEqual([]);
});

test('publish-log 损坏时显式报错，不静默当成没有记录', async () => {
  const { storage, publisher } = setup();
  const identity = createPublishIdentity(note());
  storage.setText(`.touchstone/publish-log/${identity.docId}.json`, '{ 损坏');

  await expect(publisher.read(identity.docId)).rejects.toMatchObject({ code: 'STATE_INVALID' });
  await expect(publisher.list()).rejects.toMatchObject({ code: 'STATE_INVALID' });
});

test('首次发布时记录写失败要删掉刚写的文档，不留半成品', async () => {
  const { storage, publisher } = setup();
  const identity = createPublishIdentity(note());
  const logPath = `.touchstone/publish-log/${identity.docId}.json`;

  storage.guard = (_from, to) => {
    if (to === logPath) throw new Error('log rename failed');
  };
  await expect(
    publisher.publish({
      note: note(),
      docId: identity.docId,
      title: identity.publishedTitle,
      contentHash: 'h1',
    }),
  ).rejects.toMatchObject({ code: 'RAG_PUBLISH_FAILED' });

  expect(await storage.list('custom-documents')).toEqual([]);
  expect(await storage.list('.touchstone/publish-log')).toEqual([]);
  expect([...storage.files.keys()].filter((path) => path.includes('.tmp-'))).toEqual([]);
});

test('临时文件写失败同样映射为 RAG_PUBLISH_FAILED', async () => {
  const { storage, publisher } = setup();
  const identity = createPublishIdentity(note());
  storage.writeTemp = async () => {
    throw new Error('disk full');
  };

  await expect(
    publisher.publish({
      note: note(),
      docId: identity.docId,
      title: identity.publishedTitle,
      contentHash: 'h1',
    }),
  ).rejects.toMatchObject({ code: 'RAG_PUBLISH_FAILED' });
  expect([...storage.files.keys()]).toEqual([]);
});

test('withdraw 移动文档失败时映射为 RAG_PUBLISH_FAILED 且记录保持 published', async () => {
  const { storage, publisher } = setup();
  const identity = createPublishIdentity(note());
  const record = await publisher.publish({
    note: note(),
    docId: identity.docId,
    title: identity.publishedTitle,
    contentHash: 'h1',
  });

  storage.guard = (_from, to) => {
    if (to.startsWith('.touchstone/trash/')) throw new Error('trash move failed');
  };
  await expect(publisher.withdraw(record)).rejects.toMatchObject({
    code: 'RAG_PUBLISH_FAILED',
  });

  expect(storage.text(record.docPath)).toBeDefined();
  expect((await publisher.read(identity.docId))?.status).toBe('published');
});

test('withdraw 后记录写失败且搬不回文档时报 RAG_ROLLBACK_FAILED', async () => {
  const { storage, publisher } = setup();
  const identity = createPublishIdentity(note());
  const record = await publisher.publish({
    note: note(),
    docId: identity.docId,
    title: identity.publishedTitle,
    contentHash: 'h1',
  });

  storage.guard = (_from, to) => {
    if (to.startsWith('.touchstone/publish-log/')) throw new Error('log rename failed');
    if (to === record.docPath) throw new Error('restore failed');
  };
  await expect(publisher.withdraw(record)).rejects.toMatchObject({
    code: 'RAG_ROLLBACK_FAILED',
  });
});

test('rollback 把记录标记为 failed（知识库不一致），供后续发布阻断', async () => {
  const { publisher, storage } = setup();
  const identity = createPublishIdentity(note());
  const record = await publisher.publish({
    note: note(),
    docId: identity.docId,
    title: identity.publishedTitle,
    contentHash: 'h1',
  });

  await publisher.rollback(record);

  expect((await publisher.read(identity.docId))?.status).toBe('failed');
  expect(await storage.list('.touchstone/publish-log')).toHaveLength(1);
});

test('不一致标记写不进去时报 RAG_ROLLBACK_FAILED', async () => {
  const { publisher, storage } = setup();
  const identity = createPublishIdentity(note());
  const record = await publisher.publish({
    note: note(),
    docId: identity.docId,
    title: identity.publishedTitle,
    contentHash: 'h1',
  });
  storage.guard = (_from, to) => {
    if (to.endsWith('.json')) throw new Error('disk full');
  };

  await expect(publisher.rollback(record)).rejects.toMatchObject({
    code: 'RAG_ROLLBACK_FAILED',
  });
});
