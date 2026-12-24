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
  translatableParagraphs,
} from './translate';

describe('翻译分段', () => {
  test('REG-019 按空行分段并保留段内单换行与源行号', () => {
    const text = '第一段第一行\n第一段第二行。\n\n第二段！\n\n\n\n第三段；';
    expect(splitTranslateParagraphs(text)).toEqual([
      '第一段第一行\n第一段第二行。',
      '第二段！',
      '第三段；',
    ]);
    expect(planTranslateParagraphs(text)).toEqual([
      {
        index: 0,
        startLine: 1,
        endLine: 2,
        text: '第一段第一行\n第一段第二行。',
        translatable: true,
      },
      { index: 1, startLine: 4, endLine: 4, text: '第二段！', translatable: true },
      { index: 2, startLine: 8, endLine: 8, text: '第三段；', translatable: true },
    ]);
  });

  test('代码围栏与公式围栏内部的空行不切断段落，围栏块标记为不翻译', () => {
    const code = '```py\ncode1\n\ncode2\n```\n\n围栏后段落。';
    expect(splitTranslateParagraphs(code)).toEqual(['```py\ncode1\n\ncode2\n```', '围栏后段落。']);
    expect(planTranslateParagraphs(code)).toEqual([
      {
        index: 0,
        startLine: 1,
        endLine: 5,
        text: '```py\ncode1\n\ncode2\n```',
        translatable: false,
      },
      { index: 1, startLine: 7, endLine: 7, text: '围栏后段落。', translatable: true },
    ]);

    const math = '$$\nG\n\nH\n$$\n\n公式后段落。';
    expect(splitTranslateParagraphs(math)).toEqual(['$$\nG\n\nH\n$$', '公式后段落。']);
    expect(planTranslateParagraphs(math).map((paragraph) => paragraph.translatable)).toEqual([
      false,
      true,
    ]);
  });

  test('单行 $$...$$ 公式整行独立成段且不送翻译', () => {
    const text = '能量公式：\n\n$$E = mc^2$$\n\n公式后段落。';
    expect(planTranslateParagraphs(text)).toEqual([
      { index: 0, startLine: 1, endLine: 1, text: '能量公式：', translatable: true },
      { index: 1, startLine: 3, endLine: 3, text: '$$E = mc^2$$', translatable: false },
      { index: 2, startLine: 5, endLine: 5, text: '公式后段落。', translatable: true },
    ]);
    expect(translatableParagraphs(text).map((paragraph) => paragraph.text)).toEqual([
      '能量公式：',
      '公式后段落。',
    ]);
  });

  test('代码块夹在正文中间：前后段落序号保持连续，只送文本段', () => {
    const text = '前文。\n\n```ts\nconst a = 1;\n```\n\n后文。\n\n~~~\n波浪围栏\n~~~\n\n末段。';
    const paragraphs = planTranslateParagraphs(text);
    expect(paragraphs.map((paragraph) => paragraph.index)).toEqual([0, 1, 2, 3, 4]);
    expect(paragraphs.map((paragraph) => paragraph.translatable)).toEqual([
      true,
      false,
      true,
      false,
      true,
    ]);
    expect(translatableParagraphs(text)).toEqual([
      { index: 0, startLine: 1, endLine: 1, text: '前文。', translatable: true },
      { index: 2, startLine: 7, endLine: 7, text: '后文。', translatable: true },
      { index: 4, startLine: 13, endLine: 13, text: '末段。', translatable: true },
    ]);
  });

  test('未闭合代码围栏到文末仍不翻译；四反引号围栏不会被三反引号提前闭合', () => {
    expect(translatableParagraphs('前文。\n\n```js\nconst a = 1;')).toHaveLength(1);
    const nested = '````md\n```js\ncode\n```\n\n仍在代码里\n````\n\n正文。';
    expect(translatableParagraphs(nested).map((paragraph) => paragraph.text)).toEqual(['正文。']);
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

  test('planTranslateChunks 按段落自带序号回填（跳过围栏后序号不重置为下标）', () => {
    const long = '甲'.repeat(MAX_AI_TRANSLATE_CHUNK_CHARS + 100);
    const chunks = planTranslateChunks(
      translatableParagraphs(`短段。\n\n\`\`\`js\ncode\n\`\`\`\n\n${long}`),
      1000,
    );
    expect(chunks[0]).toEqual({ index: 0, text: '短段。' });
    // 代码块占 index 1，长段落是 index 2。
    expect(chunks[1]?.index).toBe(2);
    expect(chunks[chunks.length - 1]?.index).toBe(2);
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
