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
});
