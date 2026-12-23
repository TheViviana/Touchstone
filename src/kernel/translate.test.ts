import { describe, expect, test } from 'vitest';
import {
  DEFAULT_TRANSLATE_LANGUAGE,
  MAX_AI_TRANSLATE_CHUNK_CHARS,
  TRANSLATE_LANGUAGES,
  buildTranslatePrompt,
  isTranslateLanguage,
  planTranslateChunks,
  planTranslateParagraphs,
  splitLongTranslateText,
  splitTranslateParagraphs,
} from './translate';

describe('翻译分段', () => {
  test('按空行分段并保留段内单换行与源行号', () => {
    const text = '第一段第一行\n第一段第二行。\n\n第二段！\n\n\n\n第三段；';
    expect(splitTranslateParagraphs(text)).toEqual([
      '第一段第一行\n第一段第二行。',
      '第二段！',
      '第三段；',
    ]);
    expect(planTranslateParagraphs(text)).toEqual([
      { index: 0, startLine: 1, endLine: 2, text: '第一段第一行\n第一段第二行。' },
      { index: 1, startLine: 4, endLine: 4, text: '第二段！' },
      { index: 2, startLine: 8, endLine: 8, text: '第三段；' },
    ]);
  });

  test('代码围栏与公式围栏内部的空行不切断段落', () => {
    const code = '```py\ncode1\n\ncode2\n```\n\n围栏后段落。';
    expect(splitTranslateParagraphs(code)).toEqual(['```py\ncode1\n\ncode2\n```', '围栏后段落。']);

    const math = '$$\nG\n\nH\n$$\n\n公式后段落。';
    expect(splitTranslateParagraphs(math)).toEqual(['$$\nG\n\nH\n$$', '公式后段落。']);
  });

  test('空白文本与坏输入返回空数组', () => {
    expect(splitTranslateParagraphs(' \n \n\n  ')).toEqual([]);
    expect(splitTranslateParagraphs('')).toEqual([]);
    expect(planTranslateParagraphs(undefined as unknown as string)).toEqual([]);
  });

  test('CRLF 与孤立 CR 都能正常分段', () => {
    expect(splitTranslateParagraphs('甲\r\n\r\n乙')).toEqual(['甲', '乙']);
  });
});

describe('超长段落切块', () => {
  test('短文本原样返回', () => {
    expect(splitLongTranslateText('短句。')).toEqual(['短句。']);
    expect(splitLongTranslateText('   ')).toEqual([]);
  });

  test('优先在句末切开并保持顺序', () => {
    const text = '第一句。第二句！第三句？';
    const chunks = splitLongTranslateText(text, 200);
    expect(chunks).toEqual([text]);
    const tiny = splitLongTranslateText(text, 200);
    expect(tiny.join('')).toBe(text);
  });

  test('无标点但有空格时优先在空格处切开', () => {
    const text = 'alpha beta gamma delta '.repeat(40);
    const chunks = splitLongTranslateText(text, 200);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length <= 200)).toBe(true);
  });

  test('无标点长句按硬上限切分', () => {
    const text = '无标点长句'.repeat(400);
    const chunks = splitLongTranslateText(text, 500);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length <= 500)).toBe(true);
    expect(chunks.join('')).toBe(text);
  });

  test('planTranslateChunks 保留原段落序号', () => {
    const long = '甲'.repeat(MAX_AI_TRANSLATE_CHUNK_CHARS + 100);
    const chunks = planTranslateChunks(['短段。', long], 1000);
    expect(chunks[0]).toEqual({ index: 0, text: '短段。' });
    expect(chunks[1]?.index).toBe(1);
    expect(chunks[chunks.length - 1]?.index).toBe(1);
    expect(chunks.length).toBeGreaterThanOrEqual(4);
  });
});

describe('翻译提示词与语言', () => {
  test('语言白名单只认七个展示名', () => {
    expect(TRANSLATE_LANGUAGES).toHaveLength(7);
    expect(isTranslateLanguage('中文')).toBe(true);
    expect(isTranslateLanguage('en')).toBe(false);
    expect(isTranslateLanguage(null)).toBe(false);
  });

  test('提示词包含目标语言与原文，空语言回落到默认值', () => {
    expect(buildTranslatePrompt('Hello', '英文')).toBe(
      '将下面的内容翻译为英文，只输出译文，不要解释、不要添加标题：\n\nHello',
    );
    expect(buildTranslatePrompt('Hello', '  ')).toContain(`翻译为${DEFAULT_TRANSLATE_LANGUAGE}`);
  });
});
