import { describe, expect, test } from 'vitest';
import {
  buildTranslationAlignment,
  parseTranslationAlignment,
  renderTranslationMarkdown,
  serializeTranslationAlignment,
  translationFilePaths,
} from './translate';

const source = '# 标题\n\n第一段第一行\n第一段第二行。\n\n```ts\nconst a = 1;\n```\n\n后文。';

describe('译文落盘路径', () => {
  test('按 noteId 与语言名生成 translations/<note-id>/<lang>.md 与同目录 .json', () => {
    expect(translationFilePaths('n-1', '英文')).toEqual({
      markdown: 'translations/n-1/英文.md',
      mapping: 'translations/n-1/英文.json',
    });
  });

  test('非法 noteId 抛 FILE_ESCAPE，不支持的语言抛 STATE_INVALID', () => {
    expect(() => translationFilePaths('../n1', '中文')).toThrowError(/Invalid note id/);
    expect(() => translationFilePaths('..', '中文')).toThrowError(/Invalid note id/);
    expect(() => translationFilePaths('a/b', '中文')).toThrowError(/Invalid note id/);
    try {
      translationFilePaths('.', '中文');
      throw new Error('应当抛错');
    } catch (error) {
      expect(error).toMatchObject({ code: 'FILE_ESCAPE' });
    }
    expect(() => translationFilePaths('n1', '火星文')).toThrowError(/Unsupported target language/);
  });
});

describe('对齐映射构建', () => {
  test('按源段落顺序记录段落号、源行号、原文与译文，代码围栏跳过但后续段号不错位', () => {
    const alignment = buildTranslationAlignment({
      noteId: 'n1',
      lang: '英文',
      mode: 'ai',
      sourceHash: 'abc',
      createdAt: '2026-12-24T00:00:00.000Z',
      source,
      segments: [
        { index: 0, text: 'Title' },
        { index: 1, text: 'First line' },
        { index: 1, text: 'Second line.' },
        { index: 3, text: 'After.' },
      ],
    });
    expect(alignment).toEqual({
      version: 1,
      noteId: 'n1',
      lang: '英文',
      mode: 'ai',
      sourceHash: 'abc',
      createdAt: '2026-12-24T00:00:00.000Z',
      segments: [
        { index: 0, startLine: 1, endLine: 1, source: '# 标题', text: 'Title' },
        {
          index: 1,
          startLine: 3,
          endLine: 4,
          source: '第一段第一行\n第一段第二行。',
          text: 'First line\nSecond line.',
        },
        { index: 3, startLine: 10, endLine: 10, source: '后文。', text: 'After.' },
      ],
    });
  });

  test('没有译文、段落号对不上原文或语言不在白名单时拒绝构建', () => {
    const base = {
      noteId: 'n1',
      lang: '中文',
      mode: 'online' as const,
      sourceHash: 'h',
      createdAt: '2026-12-24T00:00:00.000Z',
      source: '第一段。\n\n第二段。',
    };
    expect(() => buildTranslationAlignment({ ...base, segments: [] })).toThrowError(
      /No translation to save/,
    );
    expect(() =>
      buildTranslationAlignment({ ...base, segments: [{ index: 9, text: 'X' }] }),
    ).toThrowError(/do not align with source paragraphs/);
    expect(() =>
      buildTranslationAlignment({ ...base, lang: '火星文', segments: [{ index: 0, text: 'X' }] }),
    ).toThrowError(/Unsupported target language/);
  });
});

describe('译文 Markdown 与映射 JSON', () => {
  test('权威 Markdown 段落之间空一行、结尾带换行；序列化可无损解析', () => {
    const alignment = buildTranslationAlignment({
      noteId: 'n1',
      lang: '日文',
      mode: 'online',
      sourceHash: 'hash',
      createdAt: '2026-12-24T00:00:00.000Z',
      source: '甲。\n\n乙。',
      segments: [
        { index: 0, text: '甲の訳。' },
        { index: 1, text: '乙の訳。' },
      ],
    });
    expect(renderTranslationMarkdown(alignment)).toBe('甲の訳。\n\n乙の訳。\n');

    const raw = serializeTranslationAlignment(alignment);
    expect(raw.endsWith('\n')).toBe(true);
    expect(parseTranslationAlignment(raw)).toEqual(alignment);
  });

  test('映射损坏、版本不符或字段缺失时解析返回 null', () => {
    const valid = {
      version: 1,
      noteId: 'n1',
      lang: '中文',
      mode: 'ai',
      sourceHash: 'h',
      createdAt: '2026-12-24T00:00:00.000Z',
      segments: [{ index: 0, startLine: 1, endLine: 1, source: '甲。', text: 'A.' }],
    };
    expect(parseTranslationAlignment('not json')).toBeNull();
    expect(parseTranslationAlignment('null')).toBeNull();
    expect(parseTranslationAlignment('[]')).toBeNull();
    expect(parseTranslationAlignment(JSON.stringify({ ...valid, version: 2 }))).toBeNull();
    expect(parseTranslationAlignment(JSON.stringify({ ...valid, lang: '火星文' }))).toBeNull();
    expect(parseTranslationAlignment(JSON.stringify({ ...valid, mode: 'manual' }))).toBeNull();
    expect(parseTranslationAlignment(JSON.stringify({ ...valid, sourceHash: 1 }))).toBeNull();
    expect(parseTranslationAlignment(JSON.stringify({ ...valid, segments: [] }))).toBeNull();
    expect(parseTranslationAlignment(JSON.stringify({ ...valid, segments: 'x' }))).toBeNull();
    expect(parseTranslationAlignment(JSON.stringify({ ...valid, segments: [null] }))).toBeNull();
    expect(
      parseTranslationAlignment(
        JSON.stringify({ ...valid, segments: [{ ...valid.segments[0], index: '0' }] }),
      ),
    ).toBeNull();
    expect(
      parseTranslationAlignment(
        JSON.stringify({ ...valid, segments: [{ ...valid.segments[0], text: 1 }] }),
      ),
    ).toBeNull();
  });
});
