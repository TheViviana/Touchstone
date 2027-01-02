import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildRatios, countMarkdown } from '@kernel';
import { expect, test } from 'vitest';
import { compareGolden, formatGoldenFailure } from '../../../tests/import/golden.mjs';
import { createMarkdownImporter } from './markdown';

const fixtures = resolve(process.cwd(), 'fixtures/import');
const importer = createMarkdownImporter({
  readText: async (path) => readFileSync(path, 'utf8'),
});

test('导入 Markdown 与 expected/markdown.md 逐字一致', async () => {
  const source = `${fixtures}/markdown/note.md`;
  const expected = readFileSync(`${fixtures}/expected/markdown.md`, 'utf8');
  const result = await importer.import({ path: source, sha256: 'sha', originalPath: source });
  const comparison = compareGolden({ name: 'markdown', actual: result.markdown, expected });

  expect(comparison.ok, formatGoldenFailure(comparison)).toBe(true);
  expect(result.title).toBe('Backup Notes');
  expect(result.parser.id).toBe('markdown');
  expect(result.parser.version).not.toBe('');
  expect(result.source).toMatchObject({
    headings: 1,
    links: 0,
    images: 0,
    tables: 0,
    footnotes: 0,
  });
  expect(result.source.chars).toBeGreaterThan(0);
  expect(buildRatios(result.source, countMarkdown(result.markdown)).chars).toBe(1);
});

test('只认 Markdown 与 TXT 扩展名', () => {
  expect(importer.supports('note.md')).toBe(true);
  expect(importer.supports('NOTE.MD')).toBe(true);
  expect(importer.supports('note.markdown')).toBe(true);
  expect(importer.supports('note.txt')).toBe(true);
  expect(importer.supports('NOTE.TXT')).toBe(true);
  expect(importer.supports('note.pdf')).toBe(false);
  expect(importer.supports('note.docx')).toBe(false);
});

test('TXT 走纯文本规范化：不做 Setext/围栏归一化，合并软换行并转义 Markdown 语法', async () => {
  const raw =
    '标题\n====\n第一行\n第二行\n\n# 不是标题\n> 不是引用\n- 不是列表\n+ 不是加号列表\n1. 不是有序列表\n---\n* 不是强调*\n\n```js\nconst a = 1\n```\n';
  const result = await createMarkdownImporter({
    readText: async () => raw,
  }).import({ path: 'inbox/originals/a.txt', sha256: 'sha', originalPath: '/tmp/plain.txt' });

  expect(result.title).toBe('plain');
  expect(result.markdown).not.toMatch(/^# /m);
  expect(result.markdown).not.toMatch(/^```/m);
  expect(result.markdown).not.toContain('\n- 不是列表');
  expect(result.markdown).toContain('\\# 不是标题');
  expect(result.markdown).toContain('\\> 不是引用');
  expect(result.markdown).toContain('\\- 不是列表');
  expect(result.markdown).toContain('\\+ 不是加号列表');
  expect(result.markdown).toContain('1\\. 不是有序列表');
  expect(result.markdown).toContain('\\---');
  expect(result.markdown).toContain('\\* 不是强调\\*');
  expect(result.markdown).toContain('\\====');
  expect(result.markdown).toContain('第一行第二行');
  expect(countMarkdown(result.markdown)).toMatchObject({ headings: 0, links: 0, images: 0 });
  expect(buildRatios(result.source, countMarkdown(result.markdown)).chars).toBe(1);
});

test('正文只做规范化，不改写内容', async () => {
  const source = `${fixtures}/markdown/note.md`;
  const result = await importer.import({ path: source, sha256: 'sha', originalPath: source });

  expect(result.markdown).not.toContain('====');
  expect(result.markdown).not.toContain('* ');
  expect(result.markdown).not.toContain('~~~');
  expect(result.markdown).toContain('- Incremental backup: daily');
  expect(result.markdown).toContain('tar -czf backup.tgz /data');
});

test('没有标题时用文件名回退，不编造标题', async () => {
  const result = await createMarkdownImporter({
    readText: async () => '普通正文，没有标题。\n',
  }).import({ path: 'inbox/originals/abc.md', sha256: 'sha', originalPath: '/tmp/读书笔记.md' });

  expect(result.title).toBe('读书笔记');
  expect(result.markdown).toBe('普通正文，没有标题。\n');
});

test('空正文报 IMPORT_NO_TEXT，读取失败报 IMPORT_PARSE_FAILED', async () => {
  await expect(
    createMarkdownImporter({ readText: async () => '  \n' }).import({
      path: 'inbox/originals/abc.md',
      sha256: 'sha',
      originalPath: '/tmp/empty.md',
    }),
  ).rejects.toMatchObject({ code: 'IMPORT_NO_TEXT' });

  await expect(
    createMarkdownImporter({
      readText: async () => {
        throw new Error('EACCES');
      },
    }).import({ path: 'inbox/originals/abc.md', sha256: 'sha', originalPath: '/tmp/a.md' }),
  ).rejects.toMatchObject({ code: 'IMPORT_PARSE_FAILED' });
});

test('Markdown 导入合并段落软换行，围栏代码块、列表与硬换行保持原样', async () => {
  const raw =
    '段落第一行\n段落第二行\n\n- 列表一\n- 列表二\n\n```js\nconst a = 1\nconst b = 2\n```\n\n硬换行第一行  \n硬换行第二行\n';
  const result = await createMarkdownImporter({
    readText: async () => raw,
  }).import({ path: 'inbox/originals/a.md', sha256: 'sha', originalPath: '/tmp/a.md' });

  expect(result.markdown).toBe(
    '段落第一行段落第二行\n\n- 列表一\n- 列表二\n\n```js\nconst a = 1\nconst b = 2\n```\n\n硬换行第一行  \n硬换行第二行\n',
  );
});
