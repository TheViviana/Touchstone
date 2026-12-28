import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildRatios, countMarkdown } from '@kernel';
import { expect, test } from 'vitest';
import { compareGolden, formatGoldenFailure } from '../../../tests/import/golden.mjs';
import type { EpubBook } from './epub';
import { createEpubImporter, openEpub } from './epub';

const fixtures = resolve(process.cwd(), 'fixtures/import');
const bookPath = `${fixtures}/epub/book.epub`;
const importer = createEpubImporter({
  readBytes: async (path) => new Uint8Array(readFileSync(path)),
});

function fakeBook(html: string, options: { title?: string } = {}): EpubBook {
  return {
    title: options.title ?? '图片书',
    chapters: [{ href: 'ch1.xhtml', url: '/OEBPS/text/ch1.xhtml' }],
    async load() {
      return new DOMParser().parseFromString(html, 'text/html');
    },
    async readBinary() {
      return new Uint8Array([9, 8, 7]);
    },
  };
}

test('EPUB 与 expected/epub.md 逐字一致', async () => {
  const expected = readFileSync(`${fixtures}/expected/epub.md`, 'utf8');
  const result = await importer.import({ path: bookPath, sha256: 'sha', originalPath: bookPath });
  const comparison = compareGolden({ name: 'epub', actual: result.markdown, expected });

  expect(comparison.ok, formatGoldenFailure(comparison)).toBe(true);
  expect(result.title).toBe('Backup Handbook');
  expect(result.parser.id).toBe('epub');
  expect(result.parser.version).not.toBe('');
  expect(result.assets).toEqual([]);
  expect(result.source).toMatchObject({ headings: 2, links: 0, images: 0, tables: 0 });
  expect(result.source.chars).toBeGreaterThan(0);
  expect(buildRatios(result.source, countMarkdown(result.markdown)).chars).toBe(1);
});

test('按 spine 顺序输出章节，章节标题提升为二级标题', async () => {
  const result = await importer.import({ path: bookPath, sha256: 'sha', originalPath: bookPath });

  expect(result.markdown.indexOf('## Chapter 1: Backup Basics')).toBeLessThan(
    result.markdown.indexOf('## Chapter 2: Restore Drill'),
  );
  expect(result.markdown.startsWith('## Chapter 1: Backup Basics\n')).toBe(true);
  expect(result.markdown).not.toMatch(/^# Chapter 1/m);
});

test('只认 EPUB 扩展名', () => {
  expect(importer.supports('a.epub')).toBe(true);
  expect(importer.supports('A.EPUB')).toBe(true);
  expect(importer.supports('a.html')).toBe(false);
  expect(importer.supports('a.pdf')).toBe(false);
});

test('真实 EPUB 归档可按 spine 读取章节与二进制资源', async () => {
  const book = await openEpub(new Uint8Array(readFileSync(bookPath)));

  expect(book.title).toBe('Backup Handbook');
  expect(book.chapters.map((chapter) => chapter.url)).toEqual([
    '/OEBPS/ch1.xhtml',
    '/OEBPS/ch2.xhtml',
  ]);
  const bytes = await book.readBinary('/OEBPS/ch1.xhtml');
  expect(bytes).not.toBeNull();
  expect(bytes?.length).toBeGreaterThan(100);
});

test('章节内图片按 href 相对解析，读取不到时保留引用并告警', async () => {
  const book = fakeBook(
    '<html><body><h1>第一章</h1><p><img src="../images/p.png" alt="插图" /></p>' +
      '<p><img src="missing.png" alt="缺失" /></p></body></html>',
  );
  const requested: string[] = [];
  book.readBinary = async (url) => {
    requested.push(url);
    return url.endsWith('missing.png') ? null : new Uint8Array([9, 8, 7]);
  };
  const result = await createEpubImporter({
    readBytes: async () => new Uint8Array(),
    openBook: async () => book,
  }).import({ path: 'inbox/originals/a.epub', sha256: 'sha', originalPath: '/tmp/a.epub' });

  expect(requested).toEqual(['/OEBPS/images/p.png', '/OEBPS/text/missing.png']);
  expect(result.markdown).toContain('## 第一章');
  expect(result.markdown).toContain('![插图](image-1.png)');
  expect(result.markdown).toContain('![缺失](missing.png)');
  expect(result.assets).toHaveLength(1);
  expect(result.assets[0]).toMatchObject({ name: 'image-1.png', mediaType: 'image/png' });
  expect([...result.assets[0]!.bytes]).toEqual([9, 8, 7]);
  expect(result.warnings).toHaveLength(1);
  expect(result.warnings[0]).toContain('图片');
});

test('缺少书名时回退首个章节标题或文件名；空书报 IMPORT_NO_TEXT', async () => {
  const untitled = await createEpubImporter({
    readBytes: async () => new Uint8Array(),
    openBook: async () => fakeBook('<body><h1>无书名</h1><p>正文</p></body>', { title: '' }),
  }).import({ path: 'inbox/originals/a.epub', sha256: 'sha', originalPath: '/tmp/备份手册.epub' });
  expect(untitled.title).toBe('无书名');

  await expect(
    createEpubImporter({
      readBytes: async () => new Uint8Array(),
      openBook: async () => fakeBook('<body><p>   </p></body>', { title: '' }),
    }).import({ path: 'inbox/originals/a.epub', sha256: 'sha', originalPath: '/tmp/空书.epub' }),
  ).rejects.toMatchObject({ code: 'IMPORT_NO_TEXT' });
});

test('解析失败映射为 IMPORT_PARSE_FAILED，读取失败不吞错误码', async () => {
  await expect(
    createEpubImporter({
      readBytes: async () => new Uint8Array(),
      openBook: async () => {
        throw new Error('bad epub');
      },
    }).import({ path: 'inbox/originals/a.epub', sha256: 'sha', originalPath: '/tmp/a.epub' }),
  ).rejects.toMatchObject({ code: 'IMPORT_PARSE_FAILED' });

  await expect(
    createEpubImporter({
      readBytes: async () => {
        throw new Error('EACCES');
      },
    }).import({ path: 'inbox/originals/a.epub', sha256: 'sha', originalPath: '/tmp/a.epub' }),
  ).rejects.toMatchObject({ code: 'IMPORT_PARSE_FAILED' });
});

test('无 h1 时保留原 h2 标题，正文缺 body 的章节跳过，缺省 innerHTML 之外的资源地址告警', async () => {
  const book: EpubBook = {
    title: '  ',
    chapters: [
      { href: 'empty.xhtml', url: '/OEBPS/empty.xhtml' },
      { href: 'doc.xhtml', url: '/OEBPS/text/doc.xhtml' },
    ],
    async load(url) {
      if (url.endsWith('empty.xhtml'))
        return { body: null, documentElement: null } as unknown as Document;
      return new DOMParser().parseFromString(
        '<html><body><h2>原有标题</h2>' +
          '<p><img src="../images/r.png" /></p>' +
          '<p><img src="data:image/png;base64,***" /></p>' +
          '<p><img src="https://cdn.example.com/x.png" /></p>' +
          '<p><img src="missing.png" /></p>' +
          '<p><img /></p></body></html>',
        'text/html',
      );
    },
    async readBinary(url) {
      if (url.endsWith('missing.png')) throw new Error('io');
      return new Uint8Array([1, 2]);
    },
  };
  const result = await createEpubImporter({
    readBytes: async () => new Uint8Array(),
    openBook: async () => book,
  }).import({
    path: 'inbox/originals/.epub',
    sha256: 'sha',
    originalPath: 'inbox/originals/.epub',
  });

  expect(result.title).toBe('原有标题');
  expect(result.markdown).toContain('## 原有标题');
  expect(result.markdown).toContain('![](image-1.png)');
  expect(result.markdown).toContain('https://cdn.example.com/x.png');
  expect(result.assets).toHaveLength(1);
  expect(result.warnings).toEqual(
    expect.arrayContaining([
      expect.stringContaining('内联图片无法解码'),
      expect.stringContaining('图片无法读取'),
      expect.stringContaining('图片缺少可用地址'),
    ]),
  );
});

test('无可用标题且文件无后缀时退回文件名本身', async () => {
  const result = await createEpubImporter({
    readBytes: async () => new Uint8Array(),
    openBook: async () => ({
      title: '',
      chapters: [{ href: 'ch.xhtml', url: '/ch.xhtml' }],
      async load() {
        return new DOMParser().parseFromString(
          '<html><body><p>正文</p></body></html>',
          'text/html',
        );
      },
      async readBinary() {
        return null;
      },
    }),
  }).import({
    path: 'inbox/originals/无后缀文件',
    sha256: 'sha',
    originalPath: 'inbox/originals/无后缀文件',
  });

  expect(result.title).toBe('无后缀文件');
});

test('章节读取失败映射为 IMPORT_PARSE_FAILED', async () => {
  await expect(
    createEpubImporter({
      readBytes: async () => new Uint8Array(),
      openBook: async () => ({
        title: '书',
        chapters: [{ href: 'ch.xhtml', url: '/ch.xhtml' }],
        async load() {
          throw new Error('broken chapter');
        },
        async readBinary() {
          return null;
        },
      }),
    }).import({ path: 'a.epub', sha256: 'sha', originalPath: 'a.epub' }),
  ).rejects.toMatchObject({ code: 'IMPORT_PARSE_FAILED' });
});

test('EPUB 导入合并章节段落软换行，保留 <br> 与代码块', async () => {
  const result = await createEpubImporter({
    readBytes: async () => new Uint8Array(),
    openBook: async () =>
      fakeBook(
        '<html><body><h1>第一章</h1><p>第一行内容\n第二行内容</p>' +
          '<p>line one\nline two</p><p>硬换行前<br>硬换行后</p>' +
          '<pre><code>x = 1\ny = 2</code></pre></body></html>',
      ),
  }).import({ path: 'a.epub', sha256: 'sha', originalPath: 'a.epub' });

  expect(result.markdown).toContain('## 第一章\n\n第一行内容 第二行内容');
  expect(result.markdown).toContain('line one line two');
  expect(result.markdown).toContain('硬换行前  \n硬换行后');
  expect(result.markdown).toContain('```\nx = 1\ny = 2\n```');
});
