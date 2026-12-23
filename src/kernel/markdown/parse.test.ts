import type { Code, List, Table } from 'mdast';
import { visit } from 'unist-util-visit';
import { expect, test } from 'vitest';
import { parseMarkdownDocument } from './parse';
import { countTextStats, textStats } from './text-stats';

test('GFM 表格保留对齐，任务列表保留勾选状态', () => {
  const doc = parseMarkdownDocument(
    '| 方案 | 成本 |\n| :--- | ---: |\n| 全量 | 高 |\n\n- [x] 完成\n- [ ] 未完成',
  );
  const tables: Table[] = [];
  const lists: List[] = [];
  visit(doc.root, (node) => {
    if (node.type === 'table') tables.push(node);
    if (node.type === 'list') lists.push(node);
  });
  expect(tables[0]?.align).toEqual(['left', 'right']);
  expect(
    lists[0]?.children.map((item) => (item.type === 'listItem' ? item.checked : null)),
  ).toEqual([true, false]);
});

test('脚注、删除线与行内公式进入 AST', () => {
  const doc = parseMarkdownDocument('脚注[^1]\n\n~~删除~~ 与 $x^2$\n\n[^1]: 注释');
  const types: string[] = [];
  visit(doc.root, (node) => {
    types.push(node.type);
  });
  expect(types).toContain('footnoteReference');
  expect(types).toContain('footnoteDefinition');
  expect(types).toContain('delete');
  expect(types).toContain('inlineMath');
});

test('双链保留目标、别名与嵌入标记', () => {
  const doc = parseMarkdownDocument('见 [[备份策略]]、[[恢复#演练|演练章节]] 与 ![[卡片]]');
  expect(doc.wikiLinks).toEqual([
    expect.objectContaining({ target: '备份策略', alias: null, heading: null, embed: false }),
    expect.objectContaining({ target: '恢复', heading: '演练', alias: '演练章节', embed: false }),
    expect.objectContaining({ target: '卡片', embed: true }),
  ]);
});

test('代码块里的双链与标签不计入索引', () => {
  const doc = parseMarkdownDocument('```md\n[[假链接]] #假标签\n```\n\n真实 [[链接]] #真标签');
  expect(doc.wikiLinks.map((link) => link.target)).toEqual(['链接']);
  expect(doc.tags.map((tag) => tag.tag)).toEqual(['真标签']);
});

test('==高亮== 转成带 mark 标记的节点', () => {
  const doc = parseMarkdownDocument('这是 ==关键结论== 与 ==第二处==');
  const marks: string[] = [];
  visit(doc.root, 'strong', (node) => {
    if ((node.data as Record<string, unknown> | undefined)?.mark !== true) return;
    const first = node.children[0];
    marks.push(first?.type === 'text' ? first.value : '');
  });
  expect(marks).toEqual(['关键结论', '第二处']);
});

test('callout 识别类型并剥离标记', () => {
  const doc = parseMarkdownDocument('> [!WARNING] 先备份\n> 再执行迁移');
  const block = doc.root.children[0];
  expect(block?.type).toBe('blockquote');
  expect((block?.data as Record<string, unknown> | undefined)?.callout).toEqual({
    type: 'warning',
    title: '先备份',
  });
});

test('标题锚点去重并保留层级与行号', () => {
  const doc = parseMarkdownDocument('# 部署\n\n## 部署\n\n## 回滚');
  expect(doc.outline).toEqual([
    { id: '部署', text: '部署', depth: 1, line: 1 },
    { id: '部署-1', text: '部署', depth: 2, line: 3 },
    { id: '回滚', text: '回滚', depth: 2, line: 5 },
  ]);
});

test('标题锚点丢弃标点并保留中文', () => {
  const doc = parseMarkdownDocument('## 3. 备份 / 恢复（演练）');
  expect(doc.outline[0]?.id).toBe('3-备份-恢复演练');
});

test('外部链接只收录 http/https/mailto', () => {
  const doc = parseMarkdownDocument('[文档](https://example.com) [内部](attachments/a.pdf)');
  expect(doc.links).toEqual([{ url: 'https://example.com', text: '文档', line: 1 }]);
});

test('代码块语言与内容不被行内规则改写', () => {
  const doc = parseMarkdownDocument('```ts\nconst a = "==不渲染==";\n```');
  const codes: Code[] = [];
  visit(doc.root, 'code', (node) => {
    codes.push(node);
  });
  expect(codes[0]).toMatchObject({ lang: 'ts', value: 'const a = "==不渲染==";' });
});

test('文本统计按中英文混合口径计数', () => {
  expect(countTextStats('本周完成 backup 3 次')).toEqual({ chars: 12, words: 7, minutes: 1 });
  expect(countTextStats('   ')).toEqual({ chars: 0, words: 0, minutes: 0 });
  // 文档级统计直接吃 AST，与纯文本口径一致。
  expect(textStats(parseMarkdownDocument('## 本周完成 backup 3 次').root)).toEqual({
    chars: 12,
    words: 7,
    minutes: 1,
  });
});
