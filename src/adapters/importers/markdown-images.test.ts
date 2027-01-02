import { expect, test } from 'vitest';
import { normalizeMineruImageRefs } from './markdown-images';

test('MinerU 图片引用归一化：相对路径映射到落盘资产文件名，缺失进 unresolvedRefs', () => {
  const markdown = [
    '# 报告',
    '![图1](images/figure-1.png)',
    '![图2](./images/figure-2.png "标题")',
    '![外链](https://example.com/a.png)',
    '![缺失](images/missing.png)',
  ].join('\n');
  const result = normalizeMineruImageRefs(markdown, ['figure-1.png', 'figure-2.png']);

  expect(result.markdown).toContain('![图1](figure-1.png)');
  expect(result.markdown).toContain('![图2](figure-2.png "标题")');
  expect(result.markdown).toContain('![外链](https://example.com/a.png)');
  expect(result.markdown).toContain('![缺失](images/missing.png)');
  expect(result.unresolvedRefs).toEqual(['images/missing.png']);
});

test('MinerU 图片引用归一化：尖括号路径与已是文件名不重复改写', () => {
  const result = normalizeMineruImageRefs('![a](<images/a b.png>)\n![b](figure.png)', [
    'a b.png',
    'figure.png',
  ]);
  expect(result.markdown).toBe('![a](<a b.png>)\n![b](figure.png)');
  expect(result.unresolvedRefs).toEqual([]);
  expect(normalizeMineruImageRefs('![x](data:image/png;base64,a)', []).unresolvedRefs).toEqual([]);
  expect(normalizeMineruImageRefs('![x]( )', []).unresolvedRefs).toEqual([]);
});
