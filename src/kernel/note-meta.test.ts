import { expect, test } from 'vitest';
import type { NoteMeta } from './note-meta';
import { parseNoteMeta } from './note-meta';

const VALID: NoteMeta = {
  id: 'note-01J8Z3K4M5N6P7Q8R9S0T1',
  title: '示例笔记',
  status: 'draft',
  verdict: 'open',
  tags: ['方法', '备份'],
  source: {
    kind: 'pdf',
    path: 'inbox/originals/3f2a.pdf',
    sha256: '3f2a',
    importedAt: '2026-12-20T09:59:00+08:00',
  },
  cleaning: { mode: 'fidelity', report: '.touchstone/coverage/note-01J8.json', coverage: 0.999 },
  rag: {
    docId: 'kb-3f2a-9c1b',
    publishedTitle: '砚/方法/备份策略.md',
    publishedAt: '2026-12-20T10:05:00+08:00',
    contentHash: '9c1b',
    workspace: 'rag2',
  },
  createdAt: '2026-12-20T09:59:00+08:00',
  updatedAt: '2026-12-20T10:04:00+08:00',
};

test('合法 frontmatter 原样通过校验', () => {
  expect(parseNoteMeta(VALID)).toEqual(VALID);
});

test('未测量的清洗结果用 null 表达', () => {
  const pending = {
    ...VALID,
    cleaning: { mode: 'fidelity' as const, report: null, coverage: null },
  };
  expect(parseNoteMeta(pending).cleaning).toEqual({
    mode: 'fidelity',
    report: null,
    coverage: null,
  });
});

test('缺字段报 STATE_INVALID 并指出字段路径', () => {
  const missing: Record<string, unknown> = { ...VALID };
  delete missing.rag;
  expect(() => parseNoteMeta(missing)).toThrowError(/rag/);
  try {
    parseNoteMeta(missing);
  } catch (error) {
    expect(error).toMatchObject({ code: 'STATE_INVALID' });
  }
});

test('枚举越界报字段路径 status', () => {
  expect(() => parseNoteMeta({ ...VALID, status: 'archived' })).toThrowError(/status/);
});

test('未知字段不被静默接受', () => {
  expect(() => parseNoteMeta({ ...VALID, extra: 1 })).toThrowError(/extra/);
});

test('coverage 超出 0..1 被拒绝并给出嵌套路径', () => {
  expect(() =>
    parseNoteMeta({ ...VALID, cleaning: { ...VALID.cleaning, coverage: 1.2 } }),
  ).toThrowError(/cleaning\.coverage/);
});

test('summary 可选：旧笔记缺省仍可解析，写入后随 frontmatter 往返保留', () => {
  expect(parseNoteMeta(VALID).summary).toBeUndefined();
  const withSummary = parseNoteMeta({ ...VALID, summary: '手写简介' });
  expect(withSummary.summary).toBe('手写简介');
});

test('source.kind 接受新值 image（ADR 0083），既有枚举仍可解析', () => {
  const imageNote = {
    ...VALID,
    source: { ...VALID.source, kind: 'image' as const, path: 'inbox/originals/p1.jpg' },
  };
  expect(parseNoteMeta(imageNote).source.kind).toBe('image');
  expect(parseNoteMeta(VALID).source.kind).toBe('pdf');
  expect(() =>
    parseNoteMeta({ ...VALID, source: { ...VALID.source, kind: 'audio' } }),
  ).toThrowError(/source\.kind/);
});
