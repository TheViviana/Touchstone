import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildRatios, countMarkdown } from '@kernel';
import { expect, test } from 'vitest';
import { compareGolden, formatGoldenFailure } from '../../../tests/import/golden.mjs';
import { createHtmlImporter } from './html';

const fixtures = resolve(process.cwd(), 'fixtures/import');
const article = `${fixtures}/html/article.html`;
const importer = createHtmlImporter({ readText: async (path) => readFileSync(path, 'utf8') });

function importHtml(html: string, originalPath = '/Users/reader/Downloads/article.html') {
  return createHtmlImporter({ readText: async () => html }).import({
    path: 'inbox/originals/abc.html',
    sha256: 'sha',
    originalPath,
  });
}

test('HTML 与 expected/html.md 逐字一致', async () => {
  const expected = readFileSync(`${fixtures}/expected/html.md`, 'utf8');
  const result = await importer.import({
    path: article,
    sha256: 'sha',
    originalPath: article,
  });
  const comparison = compareGolden({ name: 'html', actual: result.markdown, expected });

  expect(comparison.ok, formatGoldenFailure(comparison)).toBe(true);
  expect(result.title).toBe('Backup Guide');
  expect(result.parser.id).toBe('html');
  expect(result.parser.version).not.toBe('');
  expect(result.assets).toEqual([]);
  expect(result.source).toMatchObject({ headings: 1, links: 1, tables: 1, images: 0 });
  expect(result.source.chars).toBeGreaterThan(0);
  expect(buildRatios(result.source, countMarkdown(result.markdown)).chars).toBe(1);
});

test('去掉脚本、样式、导航与页脚，不产出空行噪声', async () => {
  const result = await importer.import({ path: article, sha256: 'sha', originalPath: article });

  expect(result.markdown).not.toContain('<script');
  expect(result.markdown).not.toContain('window.tracker');
  expect(result.markdown).not.toContain('<nav');
  expect(result.markdown).not.toContain('Home');
  expect(result.markdown).not.toContain('Internal use only');
  expect(result.markdown).not.toContain('color: #111');
});

test('只认 HTML 扩展名', () => {
  expect(importer.supports('a.html')).toBe(true);
  expect(importer.supports('A.HTM')).toBe(true);
  expect(importer.supports('a.epub')).toBe(false);
  expect(importer.supports('a.md')).toBe(false);
});

test('优先取 article/main/[role=main]，回退 body', async () => {
  const preferred = await importHtml(
    '<body><nav>菜单</nav><article><h1>文章</h1><p>正文</p></article><main><p>次要</p></main></body>',
  );
  expect(preferred.markdown).toBe('# 文章\n\n正文\n');
  expect(preferred.title).toBe('文章');

  const roleMain = await importHtml('<body><div role="main"><h1>角色</h1><p>正文</p></div></body>');
  expect(roleMain.markdown).toBe('# 角色\n\n正文\n');

  const body = await importHtml('<body><h1>无容器</h1><p>正文</p></body>');
  expect(body.markdown).toBe('# 无容器\n\n正文\n');
});

test('删除的脚本/导航/页脚逐块记下文本、理由与源偏移', async () => {
  const raw =
    '<body><nav>站点导航</nav><article><h1>文章</h1><p>正文</p></article>' +
    '<footer>版权所有</footer><script>console.log(1)</script></body>';

  const result = await importHtml(raw);

  expect(result.markdown).toBe('# 文章\n\n正文\n');
  const blocks = result.removedBlocks ?? [];
  expect(blocks.map((block) => block.kind)).toEqual(['nav', 'footer', 'script']);
  expect(blocks.map((block) => block.text)).toEqual(['站点导航', '版权所有', 'console.log(1)']);
  for (const block of blocks) {
    expect(block.confirmed).toBe(false);
    expect(block.reason).toContain('非正文');
  }
  const nav = blocks[0]!;
  const navOffset = nav.sourceOffset ?? [0, 0];
  expect(raw.slice(navOffset[0], navOffset[1])).toBe('<nav>站点导航</nav>');
  const script = blocks[2]!;
  const scriptOffset = script.sourceOffset ?? [0, 0];
  expect(raw.slice(scriptOffset[0], scriptOffset[1])).toBe('<script>console.log(1)</script>');
});

test('相对链接按原文位置转绝对，<base> 优先', async () => {
  const relative = await importHtml(
    '<main><h1>链接</h1><p><a href="guide/about.html">关于</a></p></main>',
  );
  expect(relative.markdown).toContain('[关于](file:///Users/reader/Downloads/guide/about.html)');

  const based = await importHtml(
    '<head><base href="https://example.com/docs/"></head><body><p><a href="/about">关于</a></p></body>',
  );
  expect(based.markdown).toContain('[关于](https://example.com/about)');
});

test('data URI 图片落为资产，相对图片保留引用并告警', async () => {
  const result = await importHtml(
    '<main><h1>图</h1><p><img src="data:image/png;base64,AAECAw==" alt="图一" /></p>' +
      '<p><img src="pics/relative.png" alt="相对" /></p></main>',
  );

  expect(result.markdown).toContain('![图一](image-1.png)');
  expect(result.markdown).toContain('![相对](pics/relative.png)');
  expect(result.assets).toHaveLength(1);
  expect(result.assets[0]).toMatchObject({ name: 'image-1.png', mediaType: 'image/png' });
  expect([...result.assets[0]!.bytes]).toEqual([0, 1, 2, 3]);
  expect(result.warnings).toHaveLength(1);
  expect(result.warnings[0]).toContain('相对路径图片');
});

test('没有标题时用文件名回退；空正文报 IMPORT_NO_TEXT；读取失败报 IMPORT_PARSE_FAILED', async () => {
  const untitled = await importHtml('<body><p>只有正文。</p></body>', '/tmp/剪藏/备份指南.html');
  expect(untitled.title).toBe('备份指南');

  await expect(importHtml('   ')).rejects.toMatchObject({ code: 'IMPORT_NO_TEXT' });

  await expect(
    createHtmlImporter({
      readText: async () => {
        throw new Error('EACCES');
      },
    }).import({ path: 'inbox/originals/a.html', sha256: 'sha', originalPath: '/tmp/a.html' }),
  ).rejects.toMatchObject({ code: 'IMPORT_PARSE_FAILED' });
});

test('图片缺少地址、内联图片损坏、空元素与源偏移无法定位都如实告警', async () => {
  const result = await importHtml(
    '<body><nav>   </nav><main><h1>图</h1>' +
      '<p><img alt="无地址" /></p>' +
      '<p><img src="data:image/png;base64,@@@" alt="损坏" /></p>' +
      '</main><SCRIPT>bad()</SCRIPT></body>',
  );

  expect(result.warnings).toEqual(
    expect.arrayContaining(['图片缺少可用地址，已保留原引用', '内联图片无法解码，已保留原引用']),
  );
  const emptyNav = result.removedBlocks?.find((block) => block.kind === 'nav');
  expect(emptyNav?.text).toBe('<nav>   </nav>');
  const script = result.removedBlocks?.find((block) => block.kind === 'script');
  expect(script?.sourceOffset).toEqual([0, 0]);
  expect(script?.reason).toContain('原文未定位');
});

test('没有扩展名的路径用原文件名，originalPath 为空时回退实际路径；仅剩删除块时正文为空', async () => {
  const noExt = await importHtml('<body><p>正文。</p></body>', '/tmp/备份指南');
  expect(noExt.title).toBe('备份指南');

  const emptyOriginal = await createHtmlImporter({
    readText: async () => '<body><p>正文。</p></body>',
  }).import({ path: 'inbox/originals/路径.html', sha256: 'sha', originalPath: '' });
  expect(emptyOriginal.title).toBe('路径');

  await expect(
    importHtml('<body><nav>只有导航</nav><footer>只有页脚</footer></body>', '/tmp/a.html'),
  ).rejects.toMatchObject({ code: 'IMPORT_NO_TEXT' });
});

function importFixture(name: string) {
  const path = `${fixtures}/html/${name}`;
  return createHtmlImporter({ readText: async (target) => readFileSync(target, 'utf8') }).import({
    path,
    sha256: 'sha',
    originalPath: path,
  });
}

test('复杂夹具：无 thead 表格的首行当表头，表格/行/单元格数不下降', async () => {
  const result = await importFixture('no-thead-table.html');
  const output = countMarkdown(result.markdown);

  expect(result.markdown).toContain('| 类型 | 频率 |\n| --- | --- |');
  expect(result.source).toMatchObject({ tables: 1, tableRows: 2, tableCells: 6 });
  expect(output).toMatchObject({ tables: 1, tableRows: 2, tableCells: 6 });
});

test('复杂夹具：嵌套表抽出为紧随其后的独立表格，结构数不下降', async () => {
  const result = await importFixture('nested-table.html');
  const output = countMarkdown(result.markdown);

  expect(result.source).toMatchObject({ tables: 2, tableRows: 2, tableCells: 8 });
  expect(output).toMatchObject({ tables: 2, tableRows: 2, tableCells: 8 });
  expect(result.markdown.indexOf('| 区域 | 明细 |')).toBeLessThan(
    result.markdown.indexOf('| 城市 | 站点 |'),
  );
  expect(result.warnings.some((warning) => warning.includes('嵌套表'))).toBe(true);
});

test('复杂夹具：跨列合并按 colspan 展开，表格行与单元格数不下降', async () => {
  const result = await importFixture('colspan-table.html');
  const output = countMarkdown(result.markdown);

  expect(result.source).toMatchObject({ tables: 1, tableRows: 2, tableCells: 8 });
  expect(output.tables).toBe(1);
  expect(output.tableRows).toBe(result.source.tableRows);
  expect(output.tableCells).toBeGreaterThanOrEqual(result.source.tableCells);
  expect(result.markdown).toContain('| 合并表头 |  | 备注 |');
});

test('复杂夹具：懒加载图片按 data-src/srcset/picture 取真实地址', async () => {
  const result = await importFixture('lazy-image.html');
  const output = countMarkdown(result.markdown);

  expect(result.source).toMatchObject({ images: 4, links: 1 });
  expect(output).toMatchObject({ images: 4, links: 1 });
  expect(result.assets).toHaveLength(1);
  expect(result.markdown).toContain('(https://example.com/b.png)');
  expect(result.markdown).toContain('(https://example.com/c.png)');
  expect(result.markdown).toContain('(https://example.com/d.webp)');
});

test('复杂夹具：snake_case 与 MAX_SIZE 按字面计字符，不被当成强调吃掉', async () => {
  const result = await importFixture('underscore-text.html');
  const output = countMarkdown(result.markdown);

  expect(result.markdown).toContain('snake\\_case');
  expect(result.markdown).toContain('MAX\\_SIZE');
  expect(buildRatios(result.source, output).chars).toBe(1);
});

test('复杂夹具：空 href 的链接按纯文本，不产出空链接', async () => {
  const result = await importFixture('empty-href.html');
  const output = countMarkdown(result.markdown);

  expect(result.source).toMatchObject({ links: 1 });
  expect(output).toMatchObject({ links: 1 });
  expect(result.markdown).not.toContain('[](');
  expect(result.markdown).toContain('没有地址');
});

test('复杂夹具：长表的行与单元格逐项不下降', async () => {
  const result = await importFixture('long-table.html');
  const output = countMarkdown(result.markdown);

  expect(result.source).toMatchObject({ tables: 1, tableRows: 14, tableCells: 45 });
  expect(output).toMatchObject({ tables: 1, tableRows: 14, tableCells: 45 });
});

test('HTML 导入合并段落内软换行，保留 <br> 硬换行、列表与围栏代码块', async () => {
  const result = await importHtml(
    '<body><article><p>第一行内容\n第二行内容</p><p>line one\nline two</p>' +
      '<p>硬换行前<br>硬换行后</p><ul><li>项目一</li></ul>' +
      '<pre><code>const a = 1;\nconst b = 2;</code></pre></article></body>',
  );

  expect(result.markdown).toContain('第一行内容 第二行内容');
  expect(result.markdown).toContain('line one line two');
  expect(result.markdown).not.toContain('line one\nline two');
  expect(result.markdown).toContain('硬换行前  \n硬换行后');
  expect(result.markdown).toContain('- 项目一');
  expect(result.markdown).toContain('```\nconst a = 1;\nconst b = 2;\n```');
});
