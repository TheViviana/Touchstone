import type { CoverageReport } from '@kernel';
import { expect, test } from 'vitest';
import { createMemoryImportStore } from './import-store';

const BYTES = new Uint8Array([0, 1, 2, 3]);
// sha256([0, 1, 2, 3])
const SHA = '054edec1d0211f624fed0cbca9d4f9400b0e491c43742af2c5b0abebf0c990d8';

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
    source: { chars: 10, headings: 1, links: 0, images: 0, tables: 0, footnotes: 0 },
    output: { chars: 10, headings: 1, links: 0, images: 0, tables: 0, footnotes: 0 },
    ratios: { chars: 1, headings: 1, links: 1, images: 1, tables: 1, footnotes: 1 },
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
});
