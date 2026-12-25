import { expect, test } from 'vitest';
import {
  CHAT_HISTORY_PATH,
  CONCEPT_TERM_LENGTH,
  CONCEPT_TERMS_LIMIT,
  conceptFilePath,
  normalizeConceptTerms,
  parseConceptNotes,
  parseLegacyConceptNotes,
  serializeConceptNotes,
} from './assistant-records';

test('概念文件路径收敛成安全单段文件名', () => {
  expect(conceptFilePath('note-01J8')).toBe('concepts/note-01J8.json');
  expect(conceptFilePath('a/b c')).toBe('concepts/a_b_c.json');
  expect(conceptFilePath('..')).toBe('concepts/_.json');
  expect(conceptFilePath('')).toBe('concepts/note.json');
  expect(conceptFilePath('x'.repeat(300))).toBe(`concepts/${'x'.repeat(120)}.json`);
  expect(CHAT_HISTORY_PATH).toBe('.touchstone/chat/sessions.json');
});

test('术语归一：去空白、去重、截断超长、丢弃非字符串并截止到上限', () => {
  expect(normalizeConceptTerms('不是数组')).toEqual([]);
  expect(normalizeConceptTerms([1, null, {}, ' 备份 ', '备份', '   '])).toEqual(['备份']);
  expect(normalizeConceptTerms(['字'.repeat(CONCEPT_TERM_LENGTH + 20)])).toEqual([
    '字'.repeat(CONCEPT_TERM_LENGTH),
  ]);
  const many = Array.from({ length: CONCEPT_TERMS_LIMIT + 20 }, (_, index) => `词${index}`);
  expect(normalizeConceptTerms(many)).toHaveLength(CONCEPT_TERMS_LIMIT);
});

test('解析落盘 JSON：缺失、损坏与形状不符都视为空，不抛错', () => {
  expect(parseConceptNotes(null)).toEqual({ terms: [], notes: {} });
  expect(parseConceptNotes('')).toEqual({ terms: [], notes: {} });
  expect(parseConceptNotes('{oops')).toEqual({ terms: [], notes: {} });
  expect(parseConceptNotes('null')).toEqual({ terms: [], notes: {} });
  expect(parseConceptNotes('[]')).toEqual({ terms: [], notes: {} });

  expect(
    parseConceptNotes(
      '{"terms":["备份","备份",3],"notes":{"备份":"每周全量","空":"   ","坏值":42}}',
    ),
  ).toEqual({ terms: ['备份'], notes: { 备份: '每周全量' } });
  // `__proto__` 经 JSON.parse 会成为自有属性，必须在读入时丢弃。
  expect(parseConceptNotes('{"terms":[],"notes":{"__proto__":"污染","备份":"ok"}}')).toEqual({
    terms: [],
    notes: { 备份: 'ok' },
  });
});

test('旧版记录迁移：v2 用自带术语表，v1 只按解释反推术语', () => {
  expect(parseLegacyConceptNotes(JSON.stringify({ notes: { 备份: '每周全量' } }))).toEqual({
    terms: ['备份'],
    notes: { 备份: '每周全量' },
  });
  expect(
    parseLegacyConceptNotes(
      JSON.stringify({ terms: ['备份', '返回栈'], notes: { 备份: '每周全量' } }),
    ),
  ).toEqual({ terms: ['备份', '返回栈'], notes: { 备份: '每周全量' } });
  expect(parseLegacyConceptNotes(null)).toEqual({ terms: [], notes: {} });
});

test('序列化后再解析得到同一份状态，且写入前先归一', () => {
  const text = serializeConceptNotes({
    terms: [' 备份 ', '备份', '返回栈'],
    notes: { 备份: '每周全量', 返回栈: '   ' },
  });
  expect(JSON.parse(text)).toEqual({ terms: ['备份', '返回栈'], notes: { 备份: '每周全量' } });
  expect(parseConceptNotes(text)).toEqual({
    terms: ['备份', '返回栈'],
    notes: { 备份: '每周全量' },
  });
});
