import type { CoverageReport, Note } from '@kernel';
import { expect, test } from 'vitest';
import { createMemoryImportStore } from './import-store';
import { sha256Hex } from '../sha256';

const BYTES = new Uint8Array([0, 1, 2, 3]);
// sha256([0, 1, 2, 3])
const SHA = '054edec1d0211f624fed0cbca9d4f9400b0e491c43742af2c5b0abebf0c990d8';

function stagedNote(id: string, updatedAt: string): Note {
  return {
    id,
    title: id,
    status: 'draft',
    verdict: 'open',
    tags: [],
    source: { kind: 'markdown', path: 'inbox/originals/x.md', sha256: 'x', importedAt: updatedAt },
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: updatedAt,
    updatedAt,
    body: '# 暂存\n',
  };
}

test('listStaging 按 updatedAt 倒序，discardStaging 移入垃圾箱并保留导入记录', async () => {
  const store = createMemoryImportStore({ now: () => '2026-12-22T10:00:00+08:00' });
  await store.writeStaging(stagedNote('note-1', '2026-12-20T10:00:00+08:00'));
  await store.writeStaging(stagedNote('note-2', '2026-12-21T10:00:00+08:00'));
  await store.writeRecord({
    id: 'import-1',
    noteId: 'note-1',
    title: 'note-1',
    sha256: 'x',
    kind: 'markdown',
    originalPath: 'inbox/originals/x.md',
    sourcePath: '/tmp/x.md',
    parser: { id: 'markdown', version: '1.0.0' },
    createdAt: '2026-12-20T10:00:00+08:00',
  });

  expect((await store.listStaging()).map((note) => note.id)).toEqual(['note-2', 'note-1']);
  expect(await store.findRecordByNoteId('note-1')).toMatchObject({ id: 'import-1' });
  expect(await store.findRecordByNoteId('note-missing')).toBeNull();

  const target = await store.discardStaging('note-1');

  expect(target).toBe('.touchstone/trash/2026-12-22T10:00:00+08:00/staging-note-1.md');
  expect(store.staging('note-1')).toBeUndefined();
  expect(store.records()).toHaveLength(1);
  expect(store.trash).toEqual([{ noteId: 'note-1', path: target }]);
  await expect(store.discardStaging('note-1')).rejects.toMatchObject({ code: 'STATE_INVALID' });
});

test('writeAttachment 按内容哈希写入 attachments 并返回路径', async () => {
  const store = createMemoryImportStore();

  const written = await store.writeAttachment({
    name: 'image-1.png',
    bytes: BYTES,
    mediaType: 'image/png',
  });

  expect(written).toEqual({ path: `attachments/${SHA}.png`, sha256: SHA });
  expect(await store.readBytes(written.path)).toEqual(BYTES);
});

test('同一份字节重复写入只保留一份，路径稳定', async () => {
  const store = createMemoryImportStore();

  const first = await store.writeAttachment({ name: 'image-1.png', bytes: BYTES });
  const second = await store.writeAttachment({ name: 'cover.png', bytes: BYTES });

  expect(second.path).toBe(first.path);
  expect(await store.readBytes(first.path)).toEqual(BYTES);
});

test('覆盖报告写到 .touchstone/coverage 并按 note-id 可回读', async () => {
  const store = createMemoryImportStore();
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
  expect(store.coverage('note-1')).toEqual(report);
  expect(JSON.parse(await store.readText(written.path))).toMatchObject({
    noteId: 'note-1',
    verdict: 'pass',
  });
  expect(await store.readCoverage('note-1')).toEqual(report);
  expect(await store.readCoverage('note-missing')).toBeNull();
});

test('staging 笔记可回读，未写入的 id 返回 null', async () => {
  const store = createMemoryImportStore();
  const note: Note = {
    id: 'note-2',
    title: '暂存笔记',
    status: 'draft',
    verdict: 'open',
    tags: [],
    source: { kind: 'markdown', path: 'inbox/originals/x.md', sha256: 'x', importedAt: 'now' },
    cleaning: { mode: 'fidelity', report: null, coverage: null },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    createdAt: 'now',
    updatedAt: 'now',
    body: '# 暂存笔记\n',
  };

  await store.writeStaging(note);

  expect(await store.readStaging('note-2')).toEqual(note);
  expect(await store.readStaging('note-missing')).toBeNull();
});

test('hashInputs 按阅读顺序拼接各页哈希后取 SHA-256，与磁盘实现同口径', async () => {
  const store = createMemoryImportStore();
  const expected = await sha256Hex(new TextEncoder().encode('a\nb'));
  await expect(store.hashInputs(['a', 'b'])).resolves.toBe(expected);
  await expect(store.hashInputs(['b', 'a'])).resolves.not.toBe(expected);
});
