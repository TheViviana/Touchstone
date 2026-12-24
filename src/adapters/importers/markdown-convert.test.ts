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
