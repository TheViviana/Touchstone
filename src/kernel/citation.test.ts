import { expect, test } from 'vitest';
import { locateSnippet } from './citation';

test('引用片段能在正文中定位，忽略空白与 Markdown 强调标记', () => {
  expect(locateSnippet('# 标题\n\n这是 **备份** 策略。', '这是 **备份** 策略')).toEqual({
    start: 6,
    end: 18,
  });
});

test('正文里没有的片段返回 null，由调用方决定怎么提示', () => {
  expect(locateSnippet('只有一段正文', '正文里没有的片段')).toBeNull();
});

test('空片段与纯空白片段不参与定位', () => {
  expect(locateSnippet('正文', '')).toBeNull();
  expect(locateSnippet('正文', '   ')).toBeNull();
});

test('片段超过 80 字时只按前 80 字匹配', () => {
  const head = '甲'.repeat(80);
  expect(locateSnippet(`${head}乙丙`, `${head}完全不存在的尾巴`)).toEqual({ start: 0, end: 80 });
});

test('定位只取第一次命中，同时给出首尾偏移便于滚动', () => {
  const body = '备份一次。\n\n备份两次。';
  expect(locateSnippet(body, '备份两次')).toEqual({ start: 7, end: 11 });
});
