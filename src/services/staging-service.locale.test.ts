import {
  createImporterRegistry,
  createMarkdownImporter,
  createMemoryImportStore,
  createMemoryJobQueue,
  createMemoryNoteRepository,
} from '@adapters';
import type { Note } from '@kernel';
import type { ImportStore } from '@ports';
import { expect, test } from 'vitest';
import { createImportService } from './import-service';
import { createStagingService } from './staging-service';

const clock = { now: () => '2026-12-20T10:00:00+08:00' };
const SOURCE = 'Backup Notes\n============\n\n* Full backup: weekly\n';
const SOURCE_PATH = '/Users/reader/Downloads/note.md';

function wire(store: ImportStore) {
  const repository = createMemoryNoteRepository([], clock);
  let seq = 0;
  const ids = { next: (prefix: string) => `${prefix}-${++seq}` };
  const imports = createImportService({
    store,
    registry: createImporterRegistry([
      createMarkdownImporter({ readText: (path) => store.readText(path) }),
    ]),
    clock,
    ids,
    jobs: createMemoryJobQueue({ clock, ids }),
  });
  const staging = createStagingService({
    imports,
    importStore: store,
    repository,
    clock,
    cleaner: {
      mode: 'clean',
      async clean(body) {
        return { body, sourceBody: body, removedBlocks: [], mergedLines: 0, warnings: [] };
      },
    },
  });
  return { repository, staging };
}

function setup(sources: Record<string, string> = { [SOURCE_PATH]: SOURCE }) {
  const store = createMemoryImportStore({ sources });
  return { store, ...wire(store) };
}

function stagedNote(): Note {
  return {
    id: 'note-x',
    title: '手写暂存',
    status: 'draft',
    verdict: 'open',
    tags: [],
    source: {
      kind: 'markdown',
      path: 'inbox/originals/x.md',
      sha256: 'x',
      importedAt: clock.now(),
    },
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
    body: '# 手写暂存\n',
  };
}

test('English：原件原因与阶段错误文案随 locale 切换，缺省仍为简体', async () => {
  const { store, staging } = setup();
  await store.writeRecord({
    id: 'import-pdf',
    noteId: 'note-pdf',
    title: 'PDF',
    sha256: 'x',
    kind: 'pdf',
    originalPath: 'inbox/originals/x.pdf',
    sourcePath: '/tmp/x.pdf',
    parser: { id: 'builtin', version: '1' },
    createdAt: clock.now(),
  });

  expect(await staging.originalText('note-pdf', 'en')).toMatchObject({
    kind: 'pdf',
    text: null,
    reason: 'PDF original is not readable text; cannot compare line by line',
  });
  await expect(staging.review('note-missing', 'en')).rejects.toMatchObject({
    message: 'Staged note not found: note-missing',
  });

  await store.writeStaging(stagedNote());
  await expect(staging.confirmBlock('note-x', 0, 'en')).rejects.toMatchObject({
    message: 'Coverage report missing; cannot confirm removed block: note-x',
  });
  await expect(staging.retransform('note-x', 'en')).rejects.toMatchObject({
    message: 'No import record found; cannot retransform: note-x',
  });
  expect(await staging.originalText('note-pdf')).toMatchObject({
    reason: 'PDF 原件不是可读文本，无法逐行对比',
  });
});
