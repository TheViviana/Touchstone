import {
  createImporterRegistry,
  createMarkdownImporter,
  createMemoryImportStore,
  createMemoryNoteRepository,
} from '@adapters';
import type { CoverageReport, Note } from '@kernel';
import { expect, test } from 'vitest';
import { createImportService } from './import-service';
import { createStagingService } from './staging-service';

const clock = { now: () => '2026-12-20T10:00:00+08:00' };
const SOURCE = 'Backup Notes\n============\n\n* Full backup: weekly\n';
const SOURCE_PATH = '/Users/reader/Downloads/note.md';

function setup(sources: Record<string, string> = { [SOURCE_PATH]: SOURCE }) {
  const store = createMemoryImportStore({ sources });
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
  });
  const staging = createStagingService({ imports, importStore: store, repository, clock });
  return { store, repository, staging };
}

function failingReport(noteId: string): CoverageReport {
  return {
    noteId,
    mode: 'fidelity',
    origin: 'import',
    source: { chars: 100, headings: 1, links: 0, images: 0, tables: 0, footnotes: 0 },
    output: { chars: 99, headings: 1, links: 0, images: 0, tables: 0, footnotes: 0 },
    ratios: { chars: 0.99, headings: 1, links: 1, images: 1, tables: 1, footnotes: 1 },
    removedBlocks: [],
    warnings: [],
    verdict: 'fail',
  };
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

test('导入后返回暂存笔记与落盘的覆盖报告', async () => {
  const { store, staging } = setup();

  const [item] = await staging.import([SOURCE_PATH]);

  expect(item!.note.title).toBe('Backup Notes');
  expect(item!.note.status).toBe('draft');
  expect(item!.report).toMatchObject({
    noteId: item!.note.id,
    mode: 'fidelity',
    origin: 'import',
    verdict: 'pass',
  });
  expect(store.coverage(item!.note.id)?.verdict).toBe('pass');
});

test('报告通过时进入审核把笔记提升进 library 并置为已审核', async () => {
  const { repository, staging } = setup();
  const [item] = await staging.import([SOURCE_PATH]);

  const promoted = await staging.enterReview(item!.note.id);

  expect(promoted.status).toBe('reviewed');
  expect(promoted.updatedAt).toBe(clock.now());
  expect((await repository.read(item!.note.id)).status).toBe('reviewed');
  expect(await repository.list()).toHaveLength(1);
});

test('报告不达标时拒绝进入审核且不写库', async () => {
  const { store, repository, staging } = setup();
  const [item] = await staging.import([SOURCE_PATH]);
  await store.writeCoverage(failingReport(item!.note.id));

  await expect(staging.enterReview(item!.note.id)).rejects.toMatchObject({
    code: 'COVERAGE_FAILED',
  });
  expect(await repository.list()).toHaveLength(0);
});

test('缺覆盖报告时拒绝进入审核', async () => {
  const { store, staging } = setup();
  await store.writeStaging(stagedNote());

  await expect(staging.enterReview('note-x')).rejects.toMatchObject({ code: 'STATE_INVALID' });
});

test('不存在暂存笔记时 review 报 STATE_INVALID', async () => {
  const { staging } = setup();

  await expect(staging.review('note-missing')).rejects.toMatchObject({ code: 'STATE_INVALID' });
});
