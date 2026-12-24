import {
  createImporterRegistry,
  createMarkdownImporter,
  createMemoryImportStore,
  createMemoryJobQueue,
  createMemoryNoteRepository,
} from '@adapters';
import type { CoverageReport, Note } from '@kernel';
import { countMarkdown, TouchstoneError } from '@kernel';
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

function failingReport(noteId: string): CoverageReport {
  return {
    noteId,
    mode: 'fidelity',
    origin: 'import',
    source: {
      chars: 100,
      headings: 1,
      links: 0,
      images: 0,
      tables: 0,
      tableRows: 0,
      tableCells: 0,
      footnotes: 0,
    },
    output: {
      chars: 99,
      headings: 1,
      links: 0,
      images: 0,
      tables: 0,
      tableRows: 0,
      tableCells: 0,
      footnotes: 0,
    },
    ratios: {
      chars: 0.99,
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

test('进入审核后暂存稿移入垃圾箱，重启 list 不再列出该笔记', async () => {
  const { store, staging } = setup();
  const [item] = await staging.import([SOURCE_PATH]);

  await staging.enterReview(item!.note.id);

  expect(store.staging(item!.note.id)).toBeUndefined();
  expect(store.trash).toHaveLength(1);
  expect(store.trash[0]?.noteId).toBe(item!.note.id);
  expect(await staging.list()).toEqual([]);
});

test('进入审核后再 review 同一笔记报 STATE_INVALID，不留下双份', async () => {
  const { repository, staging } = setup();
  const [item] = await staging.import([SOURCE_PATH]);
  await staging.enterReview(item!.note.id);

  await expect(staging.review(item!.note.id)).rejects.toMatchObject({ code: 'STATE_INVALID' });
  await expect(staging.enterReview(item!.note.id)).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
  expect(await repository.list()).toHaveLength(1);
});

test('入库成功但暂存清理失败时报错说明已入库，重试可完成清理', async () => {
  const base = createMemoryImportStore({ sources: { [SOURCE_PATH]: SOURCE } });
  let failOnce = true;
  const guarded: ImportStore = {
    ...base,
    async discardStaging(noteId) {
      if (failOnce) {
        failOnce = false;
        throw new TouchstoneError('STATE_INVALID', '垃圾箱不可写');
      }
      return base.discardStaging(noteId);
    },
  };
  const { repository, staging } = wire(guarded);
  const [item] = await staging.import([SOURCE_PATH]);

  await expect(staging.enterReview(item!.note.id)).rejects.toMatchObject({
    code: 'STATE_INVALID',
    message: expect.stringContaining('已进入知识库'),
  });
  expect(await base.readStaging(item!.note.id)).not.toBeNull();
  expect((await repository.read(item!.note.id)).status).toBe('reviewed');

  await expect(staging.enterReview(item!.note.id)).resolves.toMatchObject({ status: 'reviewed' });
  expect(await base.readStaging(item!.note.id)).toBeNull();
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

function pendingReport(noteId: string): CoverageReport {
  return {
    noteId,
    mode: 'clean',
    origin: 'import',
    source: {
      chars: 100,
      headings: 1,
      links: 0,
      images: 0,
      tables: 0,
      tableRows: 0,
      tableCells: 0,
      footnotes: 0,
    },
    output: {
      chars: 100,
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
    removedBlocks: [
      {
        kind: 'nav',
        text: '站点导航',
        sourceOffset: [10, 20],
        reason: '非正文元素',
        confirmed: false,
      },
    ],
    warnings: [],
    verdict: 'needs-confirmation',
  };
}

function structureReport(noteId: string): CoverageReport {
  const report = pendingReport(noteId);
  return {
    ...report,
    mode: 'fidelity',
    source: { ...report.source, tables: 2, tableRows: 4, tableCells: 10 },
    output: { ...report.output, tables: 2, tableRows: 4, tableCells: 8 },
    ratios: { ...report.ratios, tables: 1, tableRows: 1, tableCells: 0.8 },
    limitations: [{ metric: 'tableCells', detail: 'PDF 合并单元格未还原' }],
    removedBlocks: [],
    warnings: ['第 1 页表格按列对齐重建'],
    verdict: 'needs-confirmation',
  };
}

test('确认删除块后重算判定并把报告写回磁盘', async () => {
  const { store, staging } = setup();
  const [item] = await staging.import([SOURCE_PATH]);
  await store.writeCoverage(pendingReport(item!.note.id));

  const confirmed = await staging.confirmBlock(item!.note.id, 0);

  expect(confirmed.report?.removedBlocks[0]?.confirmed).toBe(true);
  expect(confirmed.report?.verdict).toBe('pass');
  expect(store.coverage(item!.note.id)?.removedBlocks[0]?.confirmed).toBe(true);
  expect(store.coverage(item!.note.id)?.verdict).toBe('pass');
});

test('恢复删除块把原文追加进暂存正文，并从报告里摘掉该块', async () => {
  const { store, staging } = setup();
  const [item] = await staging.import([SOURCE_PATH]);
  await store.writeCoverage(pendingReport(item!.note.id));

  const restored = await staging.restoreBlock(item!.note.id, 0);

  expect(restored.report?.removedBlocks).toEqual([]);
  expect(restored.note.body).toContain('<!-- restored: nav 10-20 -->');
  expect(restored.note.body).toContain('站点导航');
  expect(restored.note.updatedAt).toBe(clock.now());
  expect((await store.readStaging(item!.note.id))?.body).toContain('站点导航');
  expect(store.coverage(item!.note.id)?.removedBlocks).toEqual([]);
  expect(store.coverage(item!.note.id)?.output.chars).toBe(countMarkdown(restored.note.body).chars);
});

test('删除块序号越界或缺报告时确认/恢复都不放行', async () => {
  const { staging } = setup();
  const [item] = await staging.import([SOURCE_PATH]);

  await expect(staging.confirmBlock(item!.note.id, 3)).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
  await expect(staging.restoreBlock(item!.note.id, 0)).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });
});

test('重启可见：list 直接读 staging/ 列出待审项', async () => {
  const { staging } = setup();
  const [item] = await staging.import([SOURCE_PATH]);

  const listed = await staging.list();

  expect(listed.map((entry) => entry.note.id)).toEqual([item!.note.id]);
  expect(listed[0]!.report?.verdict).toBe('pass');
});

test('逐指标确认：空理由抛 STATE_INVALID，有理由后把 needs-confirmation 抬到 pass', async () => {
  const { store, staging } = setup();
  const [item] = await staging.import([SOURCE_PATH]);
  await store.writeCoverage(structureReport(item!.note.id));

  await expect(staging.acknowledge(item!.note.id, 'tableCells', '   ')).rejects.toMatchObject({
    code: 'STATE_INVALID',
  });

  const acknowledged = await staging.acknowledge(
    item!.note.id,
    'tableCells',
    'PDF 合并单元格未还原，跨列文本只写首列',
  );

  expect(acknowledged.report?.acknowledged).toEqual([
    {
      metric: 'tableCells',
      reason: 'PDF 合并单元格未还原，跨列文本只写首列',
      confirmedAt: clock.now(),
    },
  ]);
  expect(acknowledged.report?.verdict).toBe('pass');
  expect(store.coverage(item!.note.id)?.verdict).toBe('pass');
});

test('就地改正文后重测：正文落盘、输出计数与比例重算，来源计数不动', async () => {
  const { store, staging } = setup();
  const [item] = await staging.import([SOURCE_PATH]);
  const body = '# Backup Notes\n\n改过的正文\n';

  const updated = await staging.remeasure(item!.note.id, body);

  expect(updated.note.body).toBe(body);
  expect(updated.report?.source).toEqual(item!.report?.source);
  expect(updated.report?.output.chars).toBe(countMarkdown(body).chars);
  expect((await store.readStaging(item!.note.id))?.body).toBe(body);
  expect(store.coverage(item!.note.id)?.output.chars).toBe(countMarkdown(body).chars);
});

test('旧版覆盖报告缺字段时 list 自动补齐，界面不再因 undefined 白屏', async () => {
  const { store, staging } = setup();
  await store.writeStaging(stagedNote());
  await store.writeCoverage({
    noteId: 'note-x',
    mode: 'fidelity',
    origin: 'import',
    source: { chars: 10, headings: 0, links: 0, images: 0, tables: 0, footnotes: 0 },
    output: { chars: 10, headings: 0, links: 0, images: 0, tables: 0, footnotes: 0 },
    ratios: { chars: 1, headings: 1, links: 1, images: 1, tables: 1, footnotes: 1 },
    removedBlocks: [],
    warnings: [],
    verdict: 'pass',
  } as unknown as CoverageReport);

  const [listed] = await staging.list();

  expect(listed?.report?.unmeasured).toEqual([]);
  expect(listed?.report?.acknowledged).toEqual([]);
  expect(listed?.report?.limitations).toEqual([]);
  expect(listed?.report?.ratios.tableCells).toBe(1);
  expect(listed?.report?.verdict).toBe('pass');
});

test('重转复用同一笔记 id 与导入记录，重新执行一次转换', async () => {
  const { store, staging } = setup();
  const [item] = await staging.import([SOURCE_PATH]);

  const retransformed = await staging.retransform(item!.note.id);

  expect(retransformed.note.id).toBe(item!.note.id);
  expect(store.records()).toHaveLength(1);
  expect(store.records()[0]?.noteId).toBe(item!.note.id);
  expect(retransformed.report?.verdict).toBe('pass');
});

test('没有导入记录时不能重转；丢弃把暂存稿移入垃圾箱并保留原件与记录', async () => {
  const { store, staging } = setup();
  await store.writeStaging(stagedNote());

  await expect(staging.retransform('note-x')).rejects.toMatchObject({ code: 'STATE_INVALID' });

  const [item] = await staging.import([SOURCE_PATH]);
  const target = await staging.discard(item!.note.id);

  expect(target).toContain('.touchstone/trash/');
  expect(store.staging(item!.note.id)).toBeUndefined();
  expect(store.records()).toHaveLength(1);
  expect(store.originals).toHaveLength(1);
  expect(store.trash).toHaveLength(1);
});

test('原件可读时 originalText 返回原始文本，没有记录返回 null', async () => {
  const { staging } = setup();
  const [item] = await staging.import([SOURCE_PATH]);

  expect(await staging.originalText(item!.note.id)).toEqual({
    kind: 'markdown',
    text: SOURCE,
    reason: null,
  });
  expect(await staging.originalText('note-missing')).toBeNull();
});

test('二进制原件返回不可对比原因，原件读取失败也给原因', async () => {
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
  await store.writeRecord({
    id: 'import-lost',
    noteId: 'note-lost',
    title: '丢失原件',
    sha256: 'y',
    kind: 'markdown',
    originalPath: 'inbox/originals/lost.md',
    sourcePath: '/tmp/lost.md',
    parser: { id: 'markdown', version: '1' },
    createdAt: clock.now(),
  });

  expect(await staging.originalText('note-pdf')).toMatchObject({
    kind: 'pdf',
    text: null,
    reason: 'PDF 原件不是可读文本，无法逐行对比',
  });
  expect(await staging.originalText('note-lost')).toMatchObject({
    kind: 'markdown',
    text: null,
    reason: '原件读取失败，无法逐行对比',
  });
});

test('clean 执行去页眉页脚/合并断行，写入 clean 报告与待确认删除块', async () => {
  const { store, repository } = setup();
  const { createMarkdownCleaner } = await import('@adapters');
  const ids = { next: (prefix: string) => `${prefix}-clean` };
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
    cleaner: createMarkdownCleaner(),
  });
  const note = stagedNote();
  note.body = [
    '页眉标题栏',
    '第一段第一行',
    '第一段第二行',
    '',
    '填充一',
    '填充二',
    '填充三',
    '页眉标题栏',
  ].join('\n');
  const report: CoverageReport = {
    ...failingReport(note.id),
    verdict: 'pass',
    ratios: { ...failingReport(note.id).ratios, chars: 1 },
  };
  await store.writeStaging(note);
  await store.writeCoverage(report);

  const cleaned = await staging.clean(note.id);

  expect(cleaned.note.cleaning.mode).toBe('clean');
  expect(cleaned.note.body).toBe('第一段第一行第一段第二行\n\n填充一填充二填充三');
  const cleanedReport = cleaned.report;
  expect(cleanedReport).not.toBeNull();
  expect(cleanedReport?.mode).toBe('clean');
  expect(cleanedReport?.removedBlocks).toHaveLength(2);
  expect(cleanedReport?.removedBlocks[0]?.outputOffset).toBe(0);
  expect(cleanedReport?.verdict).toBe('needs-confirmation');
  expect(cleanedReport?.source.chars).toBeGreaterThan(0);
});

test('clean 报告的删除块恢复时原位插回，并随报告更新后续删除块偏移', async () => {
  const { store, repository } = setup();
  const { createMarkdownCleaner } = await import('@adapters');
  const ids = { next: (prefix: string) => `${prefix}-clean` };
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
    cleaner: createMarkdownCleaner(),
  });
  const note = stagedNote();
  note.body = ['页眉标题栏', '第一段', '', '填充一', '填充二', '填充三', '页眉标题栏'].join('\n');
  await store.writeStaging(note);
  await store.writeCoverage({
    ...failingReport(note.id),
    verdict: 'pass',
    ratios: { ...failingReport(note.id).ratios, chars: 1 },
  });
  const cleaned = await staging.clean(note.id);
  expect(cleaned.note.body).toBe('第一段\n\n填充一填充二填充三');

  const restoredHeader = await staging.restoreBlock(note.id, 0);
  expect(restoredHeader.note.body.startsWith('页眉标题栏\n第一段')).toBe(true);
  expect(restoredHeader.report?.removedBlocks).toHaveLength(1);

  // 删除块全部恢复后报告没有待确认删除块，判定回 pass。
  const restoredFooter = await staging.restoreBlock(note.id, 0);
  expect(restoredFooter.note.body).toContain('填充一填充二填充三\n页眉标题栏');
  expect(restoredFooter.report?.removedBlocks).toHaveLength(0);
  expect(restoredFooter.report?.verdict).toBe('pass');
});
