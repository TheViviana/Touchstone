import { describe, expect, test } from 'vitest';
import { parseArticleOutline } from './outline';

describe('文章大纲解析', () => {
  test('提取 ATX 标题的层级、文本与 1 基行号', () => {
    expect(parseArticleOutline('# 总览\n\n正文\n\n## 备份 ###\n\n### 全量')).toEqual([
      { id: 'line-1', line: 1, depth: 1, text: '总览' },
      { id: 'line-5', line: 5, depth: 2, text: '备份' },
      { id: 'line-7', line: 7, depth: 3, text: '全量' },
    ]);
  });

  test('跳过 frontmatter 与代码围栏内部的井号', () => {
    const text = '---\ntitle: x\n# not-heading\n---\n\n```sh\n# 注释\n```\n\n# 真标题';
    expect(parseArticleOutline(text)).toEqual([
      { id: 'line-10', line: 10, depth: 1, text: '真标题' },
    ]);
  });

  test('支持 setext 标题并跳过空标题', () => {
    const text = '一级标题\n===\n\n二级标题\n---\n\n#\n\n## ';
    expect(parseArticleOutline(text)).toEqual([
      { id: 'line-1', line: 1, depth: 1, text: '一级标题' },
      { id: 'line-4', line: 4, depth: 2, text: '二级标题' },
    ]);
  });

  test('清洗标题里的行内标记', () => {
    expect(parseArticleOutline('## **粗体** 与 `代码` 和 [链接](https://x) [[别名|目标]]')).toEqual(
      [{ id: 'line-1', line: 1, depth: 2, text: '粗体 与 代码 和 链接 目标' }],
    );
  });

  test('空文本返回空数组', () => {
    expect(parseArticleOutline('')).toEqual([]);
    expect(parseArticleOutline('---\na: 1\n---')).toEqual([]);
  });

  test('列表项后紧跟的分隔线不是 setext 标题（回归：避免点阵多出幽灵条目）', () => {
    const text = '- 第一项\n---\n\n# 真标题\n\n## 二级';
    expect(parseArticleOutline(text)).toEqual([
      { id: 'line-4', line: 4, depth: 1, text: '真标题' },
      { id: 'line-6', line: 6, depth: 2, text: '二级' },
    ]);
  });

  test('REG-018 列表项内部的标题与引用/表格内标题不进大纲（与阅读态 DOM 口径一致）', () => {
    const text = [
      '- item',
      '  # 项内缩进标题',
      '- # 项内同行标题',
      '  续行正文',
      '',
      '> # 引用标题',
      '',
      '| a | b |',
      '| --- | --- |',
      '',
      '## 真标题',
    ].join('\n');
    expect(parseArticleOutline(text)).toEqual([
      { id: 'line-11', line: 11, depth: 2, text: '真标题' },
    ]);
  });

  test('列表后的懒续行正文加分隔线不产生标题，但顶格 ATX 标题会结束列表', () => {
    expect(parseArticleOutline('- item\nfoo\n---\n\n## 后文')).toEqual([
      { id: 'line-5', line: 5, depth: 2, text: '后文' },
    ]);
    expect(parseArticleOutline('- item\nfoo\n# 顶格标题')).toEqual([
      { id: 'line-3', line: 3, depth: 1, text: '顶格标题' },
    ]);
  });

  test('多行段落 setext 标题合并为一条并取段落首行行号', () => {
    expect(parseArticleOutline('第一行\n第二行\n===\n\n正文')).toEqual([
      { id: 'line-1', line: 1, depth: 1, text: '第一行 第二行' },
    ]);
  });
});
