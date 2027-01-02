import type { CoverageReport, Note } from '@kernel';
import { expect, test, vi } from 'vitest';
import type { FsPort } from './fs';
import { createTauriImportStore } from './import-store';
import { sha256Hex } from '../sha256';

const clock = { now: () => '2026-12-20T10:00:00+08:00' };

function sample(): Note {
  return {
    id: 'note-1',
    title: '备份笔记',
    status: 'draft',
    verdict: 'open',
    tags: [],
    source: {
      kind: 'markdown',
      path: 'inbox/originals/x.md',
      sha256: 'x',
      importedAt: clock.now(),
    },
    cleaning: { mode: 'fidelity', report: '', coverage: 0 },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: clock.now(),
    updatedAt: clock.now(),
    body: '# 备份笔记\n',
  };
}

function fakeFs(initial: Record<string, string> = {}) {
  const files = new Map<string, string>(Object.entries(initial));
  const fs: FsPort = {
    async readText(path) {
      const contents = files.get(path);
      if (contents === undefined) throw new Error(`missing: ${path}`);
      return contents;
    },
    async readBytes(path) {
      const contents = files.get(path);
      if (contents === undefined) throw new Error(`missing: ${path}`);
      return new TextEncoder().encode(contents);
    },
    async writeAtomic(path, contents) {
      files.set(path, contents);
      return { hash: 'h', bytes: contents.length };
    },
    async writeBytes(path, bytes) {
      files.set(path, new TextDecoder().decode(bytes));
      return { hash: 'h', bytes: bytes.length };
    },
    async list(path) {
      return [...files.keys()]
        .filter((key) => key.startsWith(`${path}/`))
        .map((key) => ({
          name: key.slice(path.length + 1),
          path: key,
          kind: 'file' as const,
          size: files.get(key)!.length,
        }));
    },
    async stat(path) {
      return {
        exists: files.has(path),
        isFile: files.has(path),
        isDir: false,
        size: files.get(path)?.length ?? 0,
        path,
      };
    },
    async moveFile(from, to) {
      const contents = files.get(from);
      if (contents === undefined) throw new Error(`missing: ${from}`);
      files.delete(from);
      files.set(to, contents);
      return true;
    },
    async moveToTrash(path) {
      files.delete(path);
      return path;
    },
    async hashFile() {
      return 'h';
    },
  };
  return { fs, files };
}

test('原件留存走 import_store_original 命令并透传哈希', async () => {
  const { fs } = fakeFs();
  const invoke = vi.fn().mockResolvedValue({
    path: 'inbox/originals/abc.md',
    sha256: 'abc',
    created: true,
  });
  const store = createTauriImportStore({ fs, invoke });

  await expect(store.retain({ sourcePath: '/tmp/a.md', extension: 'md' })).resolves.toEqual({
    path: 'inbox/originals/abc.md',
    sha256: 'abc',
    created: true,
  });
  expect(invoke).toHaveBeenCalledWith('import_store_original', {
    sourcePath: '/tmp/a.md',
    extension: 'md',
  });
});

test('按哈希查找导入记录，损坏记录被跳过', async () => {
  const record = { id: 'import-1', sha256: 'abc', noteId: 'note-1', title: '备份笔记' };
  const { fs } = fakeFs({
    'inbox/imports/broken.json': '{not json',
    'inbox/imports/import-1.json': JSON.stringify(record),
  });
  const store = createTauriImportStore({ fs, invoke: vi.fn() });

  await expect(store.findRecordByHash('abc')).resolves.toMatchObject({ noteId: 'note-1' });
  await expect(store.findRecordByHash('none')).resolves.toBeNull();
});

test('导入记录与 staging 笔记都写入工作区', async () => {
  const { fs, files } = fakeFs();
  const store = createTauriImportStore({ fs, invoke: vi.fn() });

  await store.writeRecord({
    id: 'import-1',
    noteId: 'note-1',
    title: '备份笔记',
    sha256: 'abc',
    kind: 'markdown',
    originalPath: 'inbox/originals/abc.md',
    sourcePath: '/tmp/a.md',
    parser: { id: 'markdown', version: '1.0.0' },
    createdAt: clock.now(),
  });
  await store.writeStaging(sample());

  expect(JSON.parse(files.get('inbox/imports/import-1.json')!)).toMatchObject({
    id: 'import-1',
    sha256: 'abc',
  });
  expect(files.get('staging/note-1.md')).toContain('"id": "note-1"');
  expect(files.get('staging/note-1.md')).toContain('# 备份笔记');
});

test('覆盖报告写到工作区 .touchstone/coverage', async () => {
  const { fs, files } = fakeFs();
  const store = createTauriImportStore({ fs, invoke: vi.fn() });
  const report: CoverageReport = {
    noteId: 'note-1',
    mode: 'fidelity',
    origin: 'import',
    source: {
      chars: 10,
      headings: 1,
      links: 0,
      images: 0,
      tables: 0,
      tableRows: 0,
      tableCells: 0,
      footnotes: 0,
    },
    output: {
      chars: 10,
      headings: 1,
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
  };

  const written = await store.writeCoverage(report);

  expect(written.path).toBe('.touchstone/coverage/note-1.json');
  expect(JSON.parse(files.get(written.path)!)).toMatchObject({
    noteId: 'note-1',
    verdict: 'pass',
  });
});

test('listStaging 按 updatedAt 倒序，discardStaging 移入垃圾箱并保留导入记录', async () => {
  const { fs } = fakeFs();
  const store = createTauriImportStore({ fs, invoke: vi.fn() });
  await store.writeStaging({ ...sample(), id: 'note-1', updatedAt: '2026-12-20T10:00:00+08:00' });
  await store.writeStaging({ ...sample(), id: 'note-2', updatedAt: '2026-12-21T10:00:00+08:00' });
  await store.writeRecord({
    id: 'import-1',
    noteId: 'note-1',
    title: '备份笔记',
    sha256: 'x',
    kind: 'markdown',
    originalPath: 'inbox/originals/x.md',
    sourcePath: '/tmp/x.md',
    parser: { id: 'markdown', version: '1.0.0' },
    createdAt: clock.now(),
  });

  expect((await store.listStaging()).map((note) => note.id)).toEqual(['note-2', 'note-1']);
  expect(await store.findRecordByNoteId('note-1')).toMatchObject({ id: 'import-1' });
  expect(await store.findRecordByNoteId('note-missing')).toBeNull();

  const target = await store.discardStaging('note-1');

  expect(target).toBe('staging/note-1.md');
  expect(await store.readStaging('note-1')).toBeNull();
  expect(await store.findRecordByNoteId('note-1')).toMatchObject({ id: 'import-1' });
  await expect(store.discardStaging('note-1')).rejects.toMatchObject({ code: 'STATE_INVALID' });
});

test('staging 笔记与覆盖报告可按 note-id 回读，缺失或损坏时返回 null', async () => {
  const { fs, files } = fakeFs();
  const store = createTauriImportStore({ fs, invoke: vi.fn() });
  await store.writeStaging(sample());
  await store.writeCoverage({
    noteId: 'note-1',
    mode: 'fidelity',
    origin: 'import',
    source: {
      chars: 10,
      headings: 1,
      links: 0,
      images: 0,
      tables: 0,
      tableRows: 0,
      tableCells: 0,
      footnotes: 0,
    },
    output: {
      chars: 10,
      headings: 1,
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

  expect(await store.readStaging('note-1')).toMatchObject({ id: 'note-1', body: '# 备份笔记\n' });
  expect(await store.readStaging('note-missing')).toBeNull();
  expect(await store.readCoverage('note-1')).toMatchObject({ noteId: 'note-1', verdict: 'pass' });
  expect(await store.readCoverage('note-missing')).toBeNull();

  files.set('staging/broken.md', '没有 frontmatter 的文本');
  files.set('.touchstone/coverage/note-2.json', '{not json');
  expect(await store.readStaging('broken')).toBeNull();
  expect(await store.readCoverage('note-2')).toBeNull();
});

test('附件按内容哈希写入 attachments，命名规则与内存实现一致', async () => {
  const { fs, files } = fakeFs();
  const store = createTauriImportStore({ fs, invoke: vi.fn() });

  const written = await store.writeAttachment({
    name: 'image-1.png',
    bytes: new Uint8Array([0, 1, 2, 3]),
    mediaType: 'image/png',
  });

  const sha = '054edec1d0211f624fed0cbca9d4f9400b0e491c43742af2c5b0abebf0c990d8';
  expect(written).toEqual({ path: `attachments/${sha}.png`, sha256: sha });
  expect(files.has(`attachments/${sha}.png`)).toBe(true);
});

test('purgeNote 清理导入记录、覆盖报告、暂存稿、独享原件与附件，保留仍被其他笔记引用的文件', async () => {
  const note = {
    ...sample(),
    body: '# 备份笔记\n\n![图](attachments/unique.png)\n![共用](attachments/shared.png)',
  };
  const { fs, files } = fakeFs({
    'inbox/originals/abc.md': '原始 Markdown',
    'staging/note-1.md': '暂存稿',
    '.touchstone/coverage/note-1.json': '{}',
    'attachments/unique.png': 'u',
    'attachments/shared.png': 's',
  });
  const store = createTauriImportStore({ fs, invoke: vi.fn() });
  await store.writeRecord({
    id: 'import-1',
    noteId: 'note-1',
    title: '备份笔记',
    sha256: 'abc',
    kind: 'markdown',
    originalPath: 'inbox/originals/abc.md',
    sourcePath: '/tmp/a.md',
    parser: { id: 'markdown', version: '1.0.0' },
    createdAt: clock.now(),
  });

  await store.purgeNote({ note, otherBodies: ['另一篇也引用 ![共用](attachments/shared.png)'] });

  expect(files.has('inbox/imports/import-1.json')).toBe(false);
  expect(files.has('inbox/originals/abc.md')).toBe(false);
  expect(files.has('.touchstone/coverage/note-1.json')).toBe(false);
  expect(files.has('staging/note-1.md')).toBe(false);
  expect(files.has('attachments/unique.png')).toBe(false);
  expect(files.has('attachments/shared.png')).toBe(true);
});

test('purgeNote 不再删除仍被其他导入记录引用的共享原件', async () => {
  const { fs, files } = fakeFs({ 'inbox/originals/abc.md': '原始 Markdown' });
  const store = createTauriImportStore({ fs, invoke: vi.fn() });
  const base = {
    title: '备份笔记',
    sha256: 'abc',
    kind: 'markdown' as const,
    originalPath: 'inbox/originals/abc.md',
    sourcePath: '/tmp/a.md',
    parser: { id: 'markdown', version: '1.0.0' },
    createdAt: clock.now(),
  };
  await store.writeRecord({ ...base, id: 'import-1', noteId: 'note-1' });
  await store.writeRecord({ ...base, id: 'import-2', noteId: 'note-2' });

  await store.purgeNote({ note: sample(), otherBodies: [] });

  expect(files.has('inbox/imports/import-1.json')).toBe(false);
  expect(files.has('inbox/imports/import-2.json')).toBe(true);
  expect(files.has('inbox/originals/abc.md')).toBe(true);
});

test('hashInputs 按阅读顺序拼接各页哈希后取 SHA-256，顺序不同结果不同', async () => {
  const { fs } = fakeFs();
  const store = createTauriImportStore({ fs, invoke: vi.fn() });
  const expected = await sha256Hex(new TextEncoder().encode('a\nb'));
  await expect(store.hashInputs(['a', 'b'])).resolves.toBe(expected);
  await expect(store.hashInputs(['b', 'a'])).resolves.not.toBe(expected);
});
