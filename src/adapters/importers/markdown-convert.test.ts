import { expect, test } from 'vitest';
import { htmlToMarkdown } from './markdown-convert';

test('有序列表按起始序号编号，无 start 时从 1 开始', () => {
  expect(htmlToMarkdown('<ol start="3"><li>甲</li><li>乙</li></ol>')).toBe('3. 甲\n4. 乙');
  expect(htmlToMarkdown('<ol><li>甲</li><li>乙</li></ol>')).toBe('1. 甲\n2. 乙');
});

test('空 href 或空链接文字按纯文本处理', () => {
  expect(htmlToMarkdown('<p><a>纯文本</a> <a href="https://example.com/a">  </a></p>')).toBe(
    '纯文本',
  );
});

test('HTML 段落内软换行合并为一段，<br> 转为硬换行保留', () => {
  expect(htmlToMarkdown('<p>第一行\n第二行</p>')).toBe('第一行 第二行');
  expect(htmlToMarkdown('<p>line one\nline two</p>')).toBe('line one line two');
  expect(htmlToMarkdown('<p>第一段结束。\n第二段开始。</p>')).toBe('第一段结束。 第二段开始。');
  expect(htmlToMarkdown('<p>第一行<br>第二行</p>')).toBe('第一行  \n第二行');
  expect(htmlToMarkdown('<p>第一行<br><br>第二行</p>')).toBe('第一行  \n  \n第二行');
  expect(htmlToMarkdown('<p>软换行一\n软换行二</p><ul><li>列表项</li></ul>')).toBe(
    '软换行一 软换行二\n\n- 列表项',
  );
});
