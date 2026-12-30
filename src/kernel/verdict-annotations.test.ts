import { expect, test } from 'vitest';
import {
  ANNOTATIONS_MAX,
  cleanAnnotationInput,
  locateAnnotation,
  sanitizeAnnotation,
  sanitizeAnnotations,
} from './verdict-annotations';

test('清理标注输入：去首尾空白、缺省偏移与理由裁剪，空原文返回 null', () => {
  expect(cleanAnnotationInput({ quote: '  句子  ', verdict: 'refuted' })).toEqual({
    quote: '句子',
    start: 0,
    end: 2,
    verdict: 'refuted',
    reason: '',
  });
  expect(
    cleanAnnotationInput({
      quote: '甲'.repeat(2500),
      start: 5.9,
      end: 3,
      verdict: 'supported',
      reason: '理'.repeat(600),
    }),
  ).toMatchObject({
    start: 5,
    end: 2005,
    verdict: 'supported',
    reason: '理'.repeat(500),
  });
  expect(cleanAnnotationInput({ quote: '  ', verdict: 'open' })).toBeNull();
  // verdict 运行时被手改成非法值时回落为待验证。
  expect(cleanAnnotationInput({ quote: 'x', verdict: 'bad' as unknown as 'open' })?.verdict).toBe(
    'open',
  );
});

test('校验标注与列表：损坏条目丢弃、重复 id 去重、最多 100 条', () => {
  expect(sanitizeAnnotation(null)).toBeNull();
  expect(sanitizeAnnotation({ id: '', quote: 'x' })).toBeNull();
  expect(sanitizeAnnotation({ id: 'a', quote: '   ' })).toBeNull();
  expect(
    sanitizeAnnotation({
      id: ' a ',
      quote: ' 原文 ',
      start: -2,
      end: 0,
      verdict: 'bad',
      reason: 42,
      createdAt: 't1',
    }),
  ).toEqual({
    id: 'a',
    quote: '原文',
    start: 0,
    end: 2,
    verdict: 'open',
    reason: '',
    createdAt: 't1',
    updatedAt: 't1',
  });
  expect(
    sanitizeAnnotation({ id: 'b', quote: '原文', start: 4, end: 9, verdict: 'supported' }),
  ).toMatchObject({ start: 4, end: 9, updatedAt: '' });

  const many = Array.from({ length: 120 }, (_, i) => ({ id: `id-${i}`, quote: `句${i}` }));
  expect(
    sanitizeAnnotations([null, { id: 'x', quote: 'a' }, { id: 'x', quote: 'b' }, ...many]),
  ).toHaveLength(ANNOTATIONS_MAX);
  expect(sanitizeAnnotations('bad')).toEqual([]);
});

test('在正文中定位标注：优先使用保存偏移，正文改动后按原文重新搜索，找不到返回 null', () => {
  const body = '第一句。第二句。第三句。';
  expect(locateAnnotation(body, '第二句', body.indexOf('第二句'))).toEqual({
    start: body.indexOf('第二句'),
    end: body.indexOf('第二句') + 3,
  });
  // 插入前文后旧偏移失效，回退整篇搜索。
  expect(locateAnnotation(`新增内容。${body}`, '第二句', body.indexOf('第二句'))).toEqual({
    start: `新增内容。${body}`.indexOf('第二句'),
    end: `新增内容。${body}`.indexOf('第二句') + 3,
  });
  expect(locateAnnotation(body, '不存在的句子', 0)).toBeNull();
  expect(locateAnnotation(body, '', 0)).toBeNull();
  expect(locateAnnotation('短', '超过正文', 100)).toBeNull();
});
