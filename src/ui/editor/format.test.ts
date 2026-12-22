import { expect, test } from 'vitest';
import { insertLink, nextListPrefix, toggleWrap } from './format';

test('空选区插入一对标记并把光标放到中间', () => {
  expect(toggleWrap('abc', 1, 1, '**')).toEqual({
    from: 1,
    to: 1,
    insert: '****',
    anchor: 3,
    head: 3,
  });
});

test('选中文字时加标记并保持选中', () => {
  expect(toggleWrap('abcd', 1, 3, '**')).toEqual({
    from: 1,
    to: 3,
    insert: '**bc**',
    anchor: 3,
    head: 5,
  });
});

test('再次对同一段加标记会撤销', () => {
  const wrapped = 'a**bc**d';
  expect(toggleWrap(wrapped, 3, 5, '**')).toEqual({
    from: 1,
    to: 7,
    insert: 'bc',
    anchor: 1,
    head: 3,
  });
  expect(toggleWrap('a**bc**d', 1, 7, '**').insert).toBe('bc');
});

test('插入链接时选中 url 占位符', () => {
  expect(insertLink('abcd', 1, 3)).toEqual({
    from: 1,
    to: 3,
    insert: '[bc](url)',
    anchor: 6,
    head: 9,
  });
  expect(insertLink('', 0, 0).insert).toBe('[链接文字](url)');
});

test('回车续写列表、任务、编号与引用', () => {
  expect(nextListPrefix('- 一')).toBe('- ');
  expect(nextListPrefix('  - [x] 完成')).toBe('  - [ ] ');
  expect(nextListPrefix('3. 第三步')).toBe('4. ');
  expect(nextListPrefix('> 引用')).toBe('> ');
  expect(nextListPrefix('普通段落')).toBeNull();
});
