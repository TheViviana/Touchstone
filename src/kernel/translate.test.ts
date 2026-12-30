import { describe, expect, test } from 'vitest';
import {
  DEFAULT_TRANSLATE_LANGUAGE,
  MAX_AI_TRANSLATE_CHUNK_CHARS,
  TRANSLATE_LANGUAGES,
  buildTranslatePrompt,
  isTranslateLanguage,
  maskTranslateUrls,
  planTranslateChunks,
  planTranslateParagraphs,
  restoreTranslateUrls,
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

  test('三语提示词：zh-Hans 逐字不变，zh-Hant/en 用对应模板且目标语言仍来自 targetLang', () => {
    expect(buildTranslatePrompt('Hello', '英文', 'zh-Hans')).toBe(
      '将下面的内容翻译为英文，只输出译文，不要解释、不要添加标题：\n\nHello',
    );
    const hant = buildTranslatePrompt('Hello', '日文', 'zh-Hant');
    expect(hant).toContain('將下面的內容翻譯為日文');
    expect(hant).toContain('Hello');
    expect(hant).not.toContain('請使用繁體中文回答');
    const en = buildTranslatePrompt('Hello', '日文', 'en');
    expect(en).toContain('Translate the following content into 日文');
    expect(en).toContain('Hello');
    expect(en).not.toContain('Respond in English.');
    expect(en).not.toContain('into English');
    expect(buildTranslatePrompt('Hello', '  ', 'en')).toContain(
      `into ${DEFAULT_TRANSLATE_LANGUAGE}`,
    );
  });
});

describe('翻译 URL 过滤', () => {
  test('行内 URL 换成占位符，译文还原回原 URL', () => {
    const masked = maskTranslateUrls('详见 https://example.com/docs/a?x=1 的说明');
    expect(masked).toEqual({
      text: '详见 [[URL0]] 的说明',
      urls: ['https://example.com/docs/a?x=1'],
    });
    expect(restoreTranslateUrls('See [[URL0]] for details', masked.urls)).toBe(
      'See https://example.com/docs/a?x=1 for details',
    );
    expect(masked.text).not.toContain('example.com');
  });

  test('Markdown 链接只遮 URL、保留链接文字；多个 URL 顺序编号且不吞句末标点', () => {
    const masked = maskTranslateUrls(
      '先看[文档](https://example.com/a)，再看 https://example.org/b。',
    );
    expect(masked.text).toBe('先看[文档]([[URL0]])，再看 [[URL1]]。');
    expect(masked.urls).toEqual(['https://example.com/a', 'https://example.org/b']);
  });

  test('URL 自带括号时保留成对括号，只去掉 Markdown 链接的定界右括号', () => {
    expect(maskTranslateUrls('https://en.wikipedia.org/wiki/Foo_(bar)')).toEqual({
      text: '[[URL0]]',
      urls: ['https://en.wikipedia.org/wiki/Foo_(bar)'],
    });
    expect(maskTranslateUrls('[维基](https://en.wikipedia.org/wiki/Foo_(bar))')).toEqual({
      text: '[维基]([[URL0]])',
      urls: ['https://en.wikipedia.org/wiki/Foo_(bar)'],
    });
  });

  test('还原占位符容忍空白、大小写与全角方括号；未知占位符原样保留', () => {
    expect(
      restoreTranslateUrls('链接 [[ URL 0 ]] 和 ［［url1］］ 与 [[URL9]]', [
        'https://a.test/',
        'https://b.test/',
      ]),
    ).toBe('链接 https://a.test/ 和 https://b.test/ 与 [[URL9]]');
    expect(restoreTranslateUrls('没有占位符', ['https://a.test/'])).toBe('没有占位符');
  });

  test('纯 URL 段落不送翻译，含 URL 的正文段落仍可翻译', () => {
    const text =
      'https://example.com/only\n\n<https://example.org/auto>\n\n见 https://example.net/x 的说明。';
    const paragraphs = planTranslateParagraphs(text);
    expect(paragraphs.map((paragraph) => paragraph.translatable)).toEqual([false, false, true]);
    expect(translatableParagraphs(text).map((paragraph) => paragraph.text)).toEqual([
      '见 https://example.net/x 的说明。',
    ]);
    expect(planTranslateChunks(translatableParagraphs(text))).toEqual([
      { index: 2, text: '见 https://example.net/x 的说明。' },
    ]);
  });
});
