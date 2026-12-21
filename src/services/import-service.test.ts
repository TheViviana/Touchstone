import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createHtmlImporter,
  createImporterRegistry,
  createMarkdownImporter,
  createMemoryImportStore,
  createMemoryJobQueue,
  createPdfImporter,
} from '@adapters';
import { expect, test } from 'vitest';
import { createImportService } from './import-service';

const clock = { now: () => '2026-12-20T10:00:00+08:00' };
const SOURCE = 'Backup Notes\n============\n\n* Full backup: weekly\n';
const SOURCE_PATH = '/Users/reader/Downloads/note.md';

function setup(sources: Record<string, string> = { [SOURCE_PATH]: SOURCE }) {
  const store = createMemoryImportStore({ sources });
  const importer = createMarkdownImporter({ readText: (path) => store.readText(path) });
  let seq = 0;
  let jobSeq = 0;
  const jobs = createMemoryJobQueue({
    clock,
    ids: { next: (prefix: string) => `${prefix}-${++jobSeq}` },
  });
  const service = createImportService({
    store,
    registry: createImporterRegistry([importer]),
    clock,
    ids: { next: (prefix: string) => `${prefix}-${++seq}` },
    jobs,
  });
  return { store, service, jobs };
}

test('同一哈希重复导入不生成第二份原件', async () => {
  const { store, service } = setup();

  const first = (await service.start([SOURCE_PATH]))[0]!;
  const second = (await service.start([SOURCE_PATH]))[0]!;

  expect(second.noteId).toBe(first.noteId);
  expect(second.deduped).toBe(true);
  expect(first.deduped).toBe(false);
  expect(store.originals).toHaveLength(1);
});

test('导入器记下的删除块按原样进覆盖报告', async () => {
  const store = createMemoryImportStore({
    sources: {
      '/Users/reader/Downloads/page.html':
        '<body><nav>站点导航</nav><article><h1>标题</h1><p>正文</p></article></body>',
    },
  });
  let seq = 0;
  const service = createImportService({
    store,
    registry: createImporterRegistry([
      createHtmlImporter({ readText: (path) => store.readText(path) }),
    ]),
    clock,
    ids: { next: (prefix) => `${prefix}-${++seq}` },
    jobs: createMemoryJobQueue({ clock }),
  });

  const [outcome] = await service.start(['/Users/reader/Downloads/page.html']);

  const report = store.coverage(outcome!.noteId);
  expect(report?.removedBlocks).toHaveLength(1);
  expect(report?.removedBlocks[0]).toMatchObject({
    kind: 'nav',
    text: '站点导航',
    confirmed: false,
  });
  expect(report?.verdict).toBe('pass');
});

test('不支持的类型返回 IMPORT_UNSUPPORTED，且不落原件', async () => {
  const { store, service } = setup({ '/Users/reader/Downloads/a.docx': 'x' });

  await expect(service.start(['/Users/reader/Downloads/a.docx'])).rejects.toMatchObject({
    code: 'IMPORT_UNSUPPORTED',
  });
  expect(store.originals).toEqual([]);
  expect(store.records()).toEqual([]);
});

test('原件按 sha256 留存，暂存笔记写 staging，导入记录可追溯', async () => {
  const { store, service } = setup();

  const outcome = (await service.start([SOURCE_PATH]))[0]!;

  expect(outcome.noteId).toBe('note-1');
  expect(outcome.originalPath).toBe(`inbox/originals/${outcome.sha256}.md`);
  expect(await store.readText(outcome.originalPath)).toBe(SOURCE);

  const staged = store.staging(outcome.noteId)!;
  expect(staged.status).toBe('draft');
  expect(staged.source).toEqual({
    kind: 'markdown',
    path: outcome.originalPath,
    sha256: outcome.sha256,
    importedAt: clock.now(),
  });
  expect(staged.body).toBe('# Backup Notes\n\n- Full backup: weekly\n');

  const records = store.records();
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({
    id: 'import-2',
    noteId: outcome.noteId,
    sha256: outcome.sha256,
    kind: 'markdown',
    originalPath: outcome.originalPath,
    sourcePath: SOURCE_PATH,
    parser: { id: 'markdown' },
    createdAt: clock.now(),
  });
});

test('一次拖入多个文件按顺序逐个导入', async () => {
  const other = '/Users/reader/Downloads/other.md';
  const { store, service } = setup({ [SOURCE_PATH]: SOURCE, [other]: '# 其他\n' });

  const outcomes = await service.start([SOURCE_PATH, other]);

  expect(outcomes.map((item) => item.title)).toEqual(['Backup Notes', '其他']);
  expect(store.originals).toHaveLength(2);
  expect(store.records()).toHaveLength(2);
});

test('扫描件不产空笔记：原件留存，但不写 staging 与导入记录', async () => {
  const scanPath = resolve(process.cwd(), 'fixtures/import/pdf/scanned.pdf');
  const store = createMemoryImportStore({
    sources: { [scanPath]: new Uint8Array(readFileSync(scanPath)) },
  });
  const pdf = createPdfImporter({ readBytes: (path) => store.readBytes(path) });
  const service = createImportService({
    store,
    registry: createImporterRegistry([pdf]),
    clock,
    ids: { next: (prefix: string) => `${prefix}-1` },
    jobs: createMemoryJobQueue({ clock }),
  });

  await expect(service.start([scanPath])).rejects.toMatchObject({ code: 'IMPORT_NO_TEXT' });
  expect(store.originals).toHaveLength(1);
  expect(store.records()).toEqual([]);
  expect(store.staged()).toEqual([]);
});

test('导入生成保真覆盖报告，回填报告路径与字符覆盖率', async () => {
  const { store, service } = setup();

  const outcome = (await service.start([SOURCE_PATH]))[0]!;

  expect(store.staging(outcome.noteId)!.cleaning).toEqual({
    mode: 'fidelity',
    report: '.touchstone/coverage/note-1.json',
    coverage: 1,
  });
  const report = store.coverage(outcome.noteId)!;
  expect(report).toMatchObject({
    noteId: outcome.noteId,
    mode: 'fidelity',
    origin: 'import',
    verdict: 'pass',
    removedBlocks: [],
  });
  expect(report.ratios).toEqual({
    chars: 1,
    headings: 1,
    links: 1,
    images: 1,
    tables: 1,
    footnotes: 1,
  });
  expect(JSON.parse(await store.readText('.touchstone/coverage/note-1.json'))).toMatchObject({
    noteId: outcome.noteId,
    verdict: 'pass',
  });
});

test('HTML 导入的覆盖报告按源文档计标题、链接、表格与图片', async () => {
  const htmlPath = resolve(process.cwd(), 'fixtures/import/html/article.html');
  const store = createMemoryImportStore({
    sources: { [htmlPath]: readFileSync(htmlPath, 'utf8') },
  });
  const htmlImporter = createHtmlImporter({ readText: (path) => store.readText(path) });
  const service = createImportService({
    store,
    registry: createImporterRegistry([htmlImporter]),
    clock,
    ids: { next: (prefix: string) => `${prefix}-1` },
    jobs: createMemoryJobQueue({ clock }),
  });

  const outcome = (await service.start([htmlPath]))[0]!;
  const report = store.coverage(outcome.noteId)!;

  expect(report.source).toMatchObject({ headings: 1, links: 1, tables: 1, images: 0 });
  expect(report.output).toMatchObject({ headings: 1, links: 1, tables: 1, images: 0 });
  expect(report.verdict).toBe('pass');
});

test('图片资产写入 attachments，笔记正文引用改写为最终哈希路径', async () => {
  const htmlPath = '/Users/reader/Downloads/图.html';
  const html =
    '<main><h1>图</h1><p><img src="data:image/png;base64,AAECAw==" alt="示意图" /></p></main>';
  const store = createMemoryImportStore({ sources: { [htmlPath]: html } });
  const htmlImporter = createHtmlImporter({ readText: (path) => store.readText(path) });
  const service = createImportService({
    store,
    registry: createImporterRegistry([htmlImporter]),
    clock,
    ids: { next: (prefix: string) => `${prefix}-1` },
    jobs: createMemoryJobQueue({ clock }),
  });

  const outcome = (await service.start([htmlPath]))[0]!;
  const sha = '054edec1d0211f624fed0cbca9d4f9400b0e491c43742af2c5b0abebf0c990d8';
  const attachmentPath = `attachments/${sha}.png`;

  expect(store.staging(outcome.noteId)!.body).toBe(`# 图\n\n![示意图](${attachmentPath})\n`);
  expect([...(await store.readBytes(attachmentPath))]).toEqual([0, 1, 2, 3]);
});

test('导入成功留下 succeeded 任务记录，输出带上暂存笔记', async () => {
  const { service, jobs } = setup();

  const outcome = (await service.start([SOURCE_PATH]))[0]!;

  const [record] = await jobs.list();
  expect(record).toMatchObject({
    id: 'job-1',
    kind: 'import',
    status: 'succeeded',
    input: { sourcePath: SOURCE_PATH },
    output: { noteIds: [outcome.noteId], deduped: false },
    error: null,
    startedAt: clock.now(),
    finishedAt: clock.now(),
  });
});

test('导入失败留下 failed 任务记录，再抛原始错误', async () => {
  const { service, jobs } = setup({ '/Users/reader/Downloads/a.docx': 'x' });

  await expect(service.start(['/Users/reader/Downloads/a.docx'])).rejects.toMatchObject({
    code: 'IMPORT_UNSUPPORTED',
  });

  const [record] = await jobs.list();
  expect(record).toMatchObject({
    kind: 'import',
    status: 'failed',
    input: { sourcePath: '/Users/reader/Downloads/a.docx' },
    output: null,
    error: '不支持的文件类型：/Users/reader/Downloads/a.docx',
  });
});

test('重复导入去重时也记任务，输出标记 deduped', async () => {
  const { service, jobs } = setup();
  const first = (await service.start([SOURCE_PATH]))[0]!;

  await service.start([SOURCE_PATH]);

  const [record] = await jobs.list();
  expect(record).toMatchObject({
    status: 'succeeded',
    output: { noteIds: [first.noteId], deduped: true },
  });
  expect(await jobs.list()).toHaveLength(2);
});
