import { createMemoryImportStore, createMemoryNoteRepository } from '@adapters';
import type { CoverageReport, Note } from '@kernel';
import { countMarkdown } from '@kernel';
import { expect, test } from 'vitest';
import { createCleanService } from './clean-service';

const clock = { now: () => '2026-12-20T10:00:00+08:00' };
const REPORT_PATH = '.touchstone/coverage/note-1.json';

function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 'note-1',
    title: '手写笔记',
    status: 'draft',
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
    body: '# 手写笔记\n\n每周做一次全量备份。\n',
    ...overrides,
  };
}

function setup(initial: Note[] = []) {
  const importStore = createMemoryImportStore();
  const repository = createMemoryNoteRepository(initial, clock);
  const cleaning = createCleanService({ importStore, repository, clock });
  return { importStore, repository, cleaning };
}

function failingReport(): CoverageReport {
  return {
    noteId: 'note-1',
    mode: 'fidelity',
    origin: 'manual',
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
      chars: 5,
      headings: 1,
      links: 0,
      images: 0,
      tables: 0,
      tableRows: 0,
      tableCells: 0,
      footnotes: 0,
    },
    ratios: {
      chars: 0.5,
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
    verdict: 'fail',
  };
}

test('手写笔记生成 origin=manual 的保真基线并落盘', async () => {
  const { importStore, cleaning } = setup();
  const draft = note();

  const baseline = await cleaning.record(draft);

  expect(baseline).toEqual({ path: REPORT_PATH, coverage: 1 });
  expect(await importStore.readCoverage('note-1')).toMatchObject({
    noteId: 'note-1',
    mode: 'fidelity',
    origin: 'manual',
    verdict: 'pass',
  });
  const report = (await importStore.readCoverage('note-1'))!;
  expect(report.source).toEqual(countMarkdown(draft.body));
  expect(report.output).toEqual(report.source);
  expect(report.ratios).toEqual({
    chars: 1,
    headings: 1,
    links: 1,
    images: 1,
    tables: 1,
    tableRows: 1,
    tableCells: 1,
    footnotes: 1,
  });
  expect(report.removedBlocks).toEqual([]);
});

test('空正文的基线不伪造字符数，字符比按 1 处理', async () => {
  const { importStore, cleaning } = setup();

  const baseline = await cleaning.record(note({ id: 'note-empty', body: '' }));

  expect(baseline.coverage).toBe(1);
  const report = (await importStore.readCoverage('note-empty'))!;
  expect(report.source.chars).toBe(0);
  expect(report.verdict).toBe('pass');
});

test('确认后进入审核：写入 reviewed 并保留基线路径', async () => {
  const draft = note({ cleaning: { mode: 'fidelity', report: REPORT_PATH, coverage: 1 } });
  const { repository, cleaning } = setup([draft]);
  await cleaning.record(draft);

  const promoted = await cleaning.enterReview('note-1');

  expect(promoted.status).toBe('reviewed');
  expect(promoted.updatedAt).toBe(clock.now());
  const saved = await repository.read('note-1');
  expect(saved.status).toBe('reviewed');
  expect(saved.cleaning).toEqual({ mode: 'fidelity', report: REPORT_PATH, coverage: 1 });
});

test('没有基线的笔记不能进入审核，状态保持不变', async () => {
  const { repository, cleaning } = setup([note()]);

  await expect(cleaning.enterReview('note-1')).rejects.toMatchObject({ code: 'STATE_INVALID' });
  expect((await repository.read('note-1')).status).toBe('draft');
});

test('基线不达标时拒绝进入审核且不写库', async () => {
  const { importStore, repository, cleaning } = setup([note()]);
  await importStore.writeCoverage(failingReport());

  await expect(cleaning.enterReview('note-1')).rejects.toMatchObject({ code: 'COVERAGE_FAILED' });
  expect((await repository.read('note-1')).status).toBe('draft');
});

test('reviewBaseline 读回库内笔记与基线报告', async () => {
  const { cleaning } = setup([note()]);
  await cleaning.record(note());

  const review = await cleaning.reviewBaseline('note-1');

  expect(review.note.id).toBe('note-1');
  expect(review.report?.origin).toBe('manual');
  expect(review.report?.verdict).toBe('pass');
});

test('尚未生成基线时 reviewBaseline 返回空报告', async () => {
  const { cleaning } = setup([note()]);

  const review = await cleaning.reviewBaseline('note-1');

  expect(review.note.id).toBe('note-1');
  expect(review.report).toBeNull();
});

test('不存在的笔记 reviewBaseline 报 STATE_INVALID', async () => {
  const { cleaning } = setup();

  await expect(cleaning.reviewBaseline('note-missing')).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
});
