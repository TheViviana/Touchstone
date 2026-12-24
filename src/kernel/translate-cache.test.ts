import { describe, expect, test } from 'vitest';
import {
  buildTranslationAlignment,
  isTranslationComplete,
  reusableTranslationSegments,
} from './translate';

const source = '甲。\n\n```ts\nconst a = 1;\n```\n\n乙。';

describe('翻译缓存复用匹配', () => {
  test('原文哈希一致时按段落号与原文文本匹配已完成的译段，忽略未翻译或对不上的段落', () => {
    const alignment = buildTranslationAlignment({
      noteId: 'n1',
      lang: '英文',
      mode: 'ai',
      sourceHash: 'hash',
      createdAt: '2026-12-24T00:00:00.000Z',
      source,
      segments: [{ index: 0, text: 'A.' }],
    });
    expect(reusableTranslationSegments(alignment, source, 'hash')).toEqual([
      { index: 0, source: '甲。', text: 'A.' },
    ]);

    const withMismatch = {
      ...alignment,
      segments: [
        { index: 0, startLine: 1, endLine: 1, source: '甲。', text: 'A.' },
        { index: 2, startLine: 7, endLine: 7, source: '旧文。', text: 'Old.' },
      ],
    };
    expect(reusableTranslationSegments(withMismatch, source, 'hash')).toEqual([
      { index: 0, source: '甲。', text: 'A.' },
    ]);
  });

  test('原文哈希不一致或结构不匹配时整篇缓存不命中', () => {
    const alignment = buildTranslationAlignment({
      noteId: 'n1',
      lang: '英文',
      mode: 'online',
      sourceHash: 'old-hash',
      createdAt: '2026-12-24T00:00:00.000Z',
      source,
      segments: [
        { index: 0, text: 'A.' },
        { index: 2, text: 'B.' },
      ],
    });
    expect(reusableTranslationSegments(alignment, source, 'new-hash')).toEqual([]);
    expect(reusableTranslationSegments(alignment, '丙。\n\n丁。', 'old-hash')).toEqual([]);
  });
});

describe('段落分块完成判定', () => {
  test('单个完整译段或全部分块源文本拼回原文都算完成', () => {
    expect(isTranslationComplete('甲。', ['甲。'])).toBe(true);
    expect(isTranslationComplete('第一句。 第二句。', ['第一句。', ' 第二句。'])).toBe(true);
    expect(isTranslationComplete('第一行\n第二行', ['第一行', '第二行'])).toBe(true);
  });

  test('缺块、多出文本或没有已完成分块都不算完成', () => {
    expect(isTranslationComplete('第一句。第二句。', [])).toBe(false);
    expect(isTranslationComplete('第一句。第二句。', ['第一句。'])).toBe(false);
    expect(isTranslationComplete('第一句。', ['第一句。', '第二句。'])).toBe(false);
    expect(isTranslationComplete('第一句。', ['另一句。'])).toBe(false);
  });
});
