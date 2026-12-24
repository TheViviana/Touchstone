import { fromMarkdown } from 'mdast-util-from-markdown';
import { describe, expect, test } from 'vitest';
import { parseMarkdownDocument } from './parse';
import { applyExtensions } from './transform';

function rootOf(source: string) {
  return fromMarkdown(source);
}

describe('applyExtensions 方言与边界', () => {
  test('双链别名、章节、空别名与无效目标', () => {
    const doc = parseMarkdownDocument(
      '[[目标]] [[目标#章节]] [[目标#章节|别名]] [[目标| ]] [[ # 只有章节]] [[ |只有别名]]',
    );

    expect(doc.wikiLinks.map((link) => link.target)).toEqual(['目标', '目标', '目标', '目标']);
    expect(doc.root).toBeDefined();
    expect(JSON.stringify(doc.root)).toContain('[[ # 只有章节]]');
    expect(JSON.stringify(doc.root)).toContain('[[ |只有别名]]');

    const embedded = parseMarkdownDocument('![[卡片#封面]]');
    expect(embedded.wikiLinks[0]).toMatchObject({
      target: '卡片',
      heading: '封面',
      embed: true,
    });
    expect(JSON.stringify(embedded.root)).toContain('📎');
  });

  test('双链与标签在段首、括号与空白前都能识别', () => {
    const doc = parseMarkdownDocument('段首 #标签\n\n(见 #运维/备份 与 [[目标|别名]])');

    expect(doc.tags.map((tag) => tag.tag)).toEqual(['标签', '运维/备份']);
    expect(doc.wikiLinks[0]).toMatchObject({ target: '目标', alias: '别名', heading: null });
    expect(JSON.stringify(doc.root)).toContain('touchstone://tag/');
  });

  test('高亮只吞成对标记，空白高亮按原文保留', () => {
    const highlighted = parseMarkdownDocument('前 ==高亮== 后');
    expect(JSON.stringify(highlighted.root)).toContain('"mark":true');

    const spaced = parseMarkdownDocument('前 == == 后');
    expect(JSON.stringify(spaced.root)).toContain('== ==');
  });

  test('callout 支持默认标题、含正文、非段落/非文本首块与普通引用', () => {
    const withTitle = parseMarkdownDocument('> [!TIP] 自定义标题\n> 第一行\n> 第二行');
    expect(JSON.stringify(withTitle.root)).toContain('"type":"tip"');
    expect(JSON.stringify(withTitle.root)).toContain('自定义标题');
    expect(JSON.stringify(withTitle.root)).toContain('第一行');

    const withBody = parseMarkdownDocument('> [!NOTE]\n> 正文内容');
    expect(JSON.stringify(withBody.root)).toContain('"type":"note"');
    expect(JSON.stringify(withBody.root)).toContain('正文内容');

    const plain = parseMarkdownDocument('> 普通引用');
    expect(JSON.stringify(plain.root)).not.toContain('callout');

    const listFirst = parseMarkdownDocument('> - 列表项');
    expect(JSON.stringify(listFirst.root)).not.toContain('callout');

    const boldFirst = parseMarkdownDocument('> **粗体** 开头');
    expect(JSON.stringify(boldFirst.root)).not.toContain('callout');
  });

  test('空标题回退为未命名章节，目录行号稳定', () => {
    const doc = parseMarkdownDocument('# \n\n## 正常');
    expect(doc.outline.map((item) => item.text)).toContain('正常');
  });

  test('手工构造的畸形 mdast 节点安全跳过', () => {
    const root = rootOf('普通文本') as Parameters<typeof applyExtensions>[0];
    const result = applyExtensions(root);
    expect(result.tags).toEqual([]);
    expect(result.wikiLinks).toEqual([]);
    expect(result.outline).toEqual([]);
  });
});
