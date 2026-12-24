import { expect, test } from 'vitest';
import { parseHTML } from 'linkedom';
import type { ConvertIssues } from './html-table';
import { convertTable, inlineMarkdown, tableToMarkdown } from './html-table';

function issues(): ConvertIssues {
  return { warnings: [], limitations: [] };
}

function tableOf(html: string): Element {
  const { document } = parseHTML(`<html><body>${html}</body></html>`);
  return document.querySelector('table')!;
}

test('无 thead 的表格用首行当表头，数据行不计表头', () => {
  const markdown = tableToMarkdown(
    tableOf(
      '<table><tr><td>类型</td><td>频率</td></tr><tr><td>全量</td><td>每周</td></tr></table>',
    ),
  );

  expect(markdown).toBe('| 类型 | 频率 |\n| --- | --- |\n| 全量 | 每周 |');
});

test('colspan 展开补空、rowspan 在后续行留空格位', () => {
  const markdown = tableToMarkdown(
    tableOf(
      '<table><tr><th colspan="2">合并</th><th>备注</th></tr>' +
        '<tr><td rowspan="2">A</td><td>1</td><td>x</td></tr>' +
        '<tr><td>2</td><td>y</td></tr></table>',
    ),
  );

  expect(markdown).toContain('| 合并 |  | 备注 |');
  expect(markdown).toContain('| A | 1 | x |');
  expect(markdown).toContain('|  | 2 | y |');
});

test('嵌套表抽出为紧随其后的独立表格，外层单元格留空', () => {
  const markdown = tableToMarkdown(
    tableOf(
      '<table><tr><th>区域</th><th>明细</th></tr><tr><td>华东</td><td>' +
        '<table><tr><th>城市</th><th>站点</th></tr><tr><td>上海</td><td>2</td></tr></table>' +
        '</td></tr></table>',
    ),
  );

  expect(markdown).toBe(
    '| 区域 | 明细 |\n| --- | --- |\n| 华东 |  |\n\n' +
      '| 城市 | 站点 |\n| --- | --- |\n| 上海 | 2 |',
  );
});

test('空表格保留原始 HTML，转换失败记 limitations 而不是丢表', () => {
  const empty = tableOf('<table></table>');
  expect(tableToMarkdown(empty)).toContain('<table>');

  const broken = {
    querySelectorAll() {
      throw new Error('boom');
    },
  } as unknown as Element;
  const report = issues();
  expect(convertTable(broken, report)).toBe('');
  expect(report.warnings).toHaveLength(1);
  expect(report.limitations).toEqual([
    { metric: 'tables', detail: '表格转换失败，已原样保留 HTML' },
  ]);
});

test('非法的 colspan/rowspan 按 1 处理，不破坏网格', () => {
  const markdown = tableToMarkdown(
    tableOf(
      '<table><tr><th colspan="abc">头</th></tr>' +
        '<tr><td rowspan="0">值</td><td>相邻</td></tr></table>',
    ),
  );

  expect(markdown).toBe('| 头 |  |\n| --- | --- |\n| 值 | 相邻 |');
});

test('行内转换覆盖换行、空强调、无地址链接与无提取地址的图片', () => {
  const { document } = parseHTML(
    '<html><body><p>前<br>后' +
      '<strong> </strong><strong>粗</strong>' +
      '<em> </em><em>斜</em>' +
      '<del> </del><del>删</del>' +
      '<code> </code><code>码</code>' +
      '<a>无地址</a><a href="https://example.com/e"></a>' +
      '<img alt="无地址"><img src="https://example.com/c.png">' +
      '<!-- 注释 --></p></body></html>',
  );

  const markdown = inlineMarkdown(document.querySelector('p')!);

  expect(markdown).toContain('前 后');
  expect(markdown).toContain('**粗**');
  expect(markdown).toContain('_斜_');
  expect(markdown).toContain('~~删~~');
  expect(markdown).toContain('`码`');
  expect(markdown).toContain('无地址');
  expect(markdown).toContain('![](https://example.com/c.png)');
  expect(markdown).not.toContain('* *');
  expect(markdown).not.toContain('__');
  expect(markdown).not.toContain('``');
  expect(markdown).not.toContain('[](https://example.com/e)');
  expect(markdown).not.toContain('注释');
});

test('行内渲染保留链接与强调，空 href 与懒加载图片按真实地址处理', () => {
  const { document } = parseHTML(
    '<html><body><p><a href="">空</a> <a href="https://example.com/a">有</a> ' +
      '<img data-src="https://example.com/b.png" alt="图" /> <strong>粗</strong> ' +
      '<table><tr><td>内层</td></tr></table></p></body></html>',
  );
  const paragraph = document.querySelector('p')!;

  const markdown = inlineMarkdown(paragraph);

  expect(markdown).toContain('空');
  expect(markdown).not.toContain('[](');
  expect(markdown).toContain('[有](https://example.com/a)');
  expect(markdown).toContain('![图](https://example.com/b.png)');
  expect(markdown).toContain('**粗**');
  expect(markdown).not.toContain('内层');
});
