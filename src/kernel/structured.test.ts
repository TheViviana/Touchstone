import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import { extractJsonObject, parseStructured } from './structured';

const schema = z.object({ items: z.array(z.string()), count: z.number().optional() });

describe('extractJsonObject', () => {
  test('直接 JSON、代码围栏与嵌入正文的 JSON 对象都能提取', () => {
    expect(extractJsonObject('{"a":1}')).toEqual({ a: 1 });
    expect(extractJsonObject('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJsonObject('结果如下：{"a":"含 } 和 { 的字符串"} 结束')).toEqual({
      a: '含 } 和 { 的字符串',
    });
    expect(extractJsonObject('前缀 {"a":"引号 \\" 与转义 \\\\"} 后缀')).toEqual({
      a: '引号 " 与转义 \\',
    });
  });

  test('非对象、空串、坏 JSON 与不闭合对象返回 null', () => {
    expect(extractJsonObject('')).toBeNull();
    expect(extractJsonObject('  ')).toBeNull();
    expect(extractJsonObject('[1,2]')).toBeNull();
    expect(extractJsonObject('{"a":')).toBeNull();
    expect(extractJsonObject('没有对象')).toBeNull();
    expect(extractJsonObject('{坏} 后面跟着 {"ok":true}')).toEqual({ ok: true });
    expect(extractJsonObject('{坏} 后面还是坏')).toBeNull();
    // 非字符串入参按空处理，不抛错。
    expect(extractJsonObject(null as unknown as string)).toBeNull();
  });
});

describe('parseStructured', () => {
  test('符合 schema 时返回解析值', () => {
    const result = parseStructured('```json\n{"items":["a","b"]}\n```', schema);
    expect(result).toEqual({ ok: true, value: { items: ['a', 'b'] } });
  });

  test('缺少 JSON 对象或不符合 schema 时给出可读原因', () => {
    expect(parseStructured('no json', schema)).toEqual({
      ok: false,
      error: 'Model output has no parseable JSON object',
    });
    const mismatch = parseStructured('{"items":"not-array"}', schema);
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.error).toContain('items: ');
    }
  });
});
