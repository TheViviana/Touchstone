import { expect, test } from 'vitest';
import {
  extractImageRefs,
  mergeBrokenRefs,
  normalizeBrokenRefs,
  validateImageRefs,
} from './markdown-images';

test('提取本地图片引用：去重并跳过外链、data 与锚点', () => {
  const markdown =
    '![a](images/a.png) ![b](images/a.png) ![c](https://x/y.png) ![d](data:image/png;base64,xx) ![e](#anchor) ![f](<images/f f.png> "标题")';
  expect(extractImageRefs(markdown)).toEqual(['images/a.png', 'images/f f.png']);
});

test('落盘后校验：可用集合命中通过，缺失引用逐条带原因', () => {
  const markdown = '![a](attachments/a.png)\n![b](images/missing.png)\n';
  const broken = validateImageRefs(markdown, new Set(['attachments/a.png']));
  expect(broken).toEqual([
    {
      kind: 'image',
      ref: 'images/missing.png',
      reason: '引用的图片不在本次落盘资产中',
    },
  ]);
  expect(validateImageRefs('![a](missing.png)', new Set())).toEqual([
    { kind: 'image', ref: 'missing.png', reason: '导入产物中没有可用的图片资产' },
  ]);
  expect(validateImageRefs(markdown, new Set(['attachments/a.png', 'images/missing.png']))).toEqual(
    [],
  );
});

test('合并断图去重且保留首次原因；读取旧报告时丢弃非法项', () => {
  const merged = mergeBrokenRefs(
    [{ kind: 'image', ref: 'x.png', reason: '导入器无法映射' }],
    [
      { kind: 'image', ref: 'x.png', reason: '落盘缺失' },
      { kind: 'link', ref: 'a.md', reason: '缺页' },
    ],
  );
  expect(merged).toEqual([
    { kind: 'image', ref: 'x.png', reason: '导入器无法映射' },
    { kind: 'link', ref: 'a.md', reason: '缺页' },
  ]);
  expect(normalizeBrokenRefs(undefined)).toEqual([]);
  expect(normalizeBrokenRefs('bad')).toEqual([]);
  expect(
    normalizeBrokenRefs([
      null,
      1,
      { kind: 'other', ref: 'a', reason: 'x' },
      { kind: 'image', ref: 1, reason: 'x' },
      { kind: 'image', ref: 'a', reason: 1 },
      { kind: 'image', ref: 'ok.png', reason: '原因' },
      { kind: 'link', ref: 'missing.md', reason: '缺页' },
    ]),
  ).toEqual([
    { kind: 'image', ref: 'ok.png', reason: '原因' },
    { kind: 'link', ref: 'missing.md', reason: '缺页' },
  ]);
  expect(normalizeBrokenRefs('bad')).toEqual([]);
  expect(extractImageRefs('![x]( )')).toEqual([]);
});
