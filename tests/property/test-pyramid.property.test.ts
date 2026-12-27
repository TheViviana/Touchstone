import type { Note } from '@kernel';
import { chunkDocument, locateSnippet, parseMarkdownDocument } from '@kernel';
import { parseNote, serializeNote } from '@adapters';
import * as fc from 'fast-check';
import { expect, test } from 'vitest';

const SEED = 20261227;

const markdownLine = fc.constantFrom(
  '# 标题',
  '## 小节',
  '正文段落文本',
  '**粗体** 与 *斜体*',
  '`行内代码`',
  '```\nconst a = 1;\n```',
  '- 列表项',
  '| a | b |\n| - | - |\n| 1 | 2 |',
  '[外链](https://example.com/path)',
  '[[双链目标|别名]]',
  '#标签',
  '$$x^2 + y^2$$',
  '> 引用段落',
  '',
  '---',
  '📚 emoji 与中文',
);

const markdownSource = fc.oneof(
  fc.array(markdownLine, { maxLength: 16 }).map((lines) => lines.join('\n')),
  fc.string({ maxLength: 160 }),
);

const chunkText = fc
  .array(
    fc.constantFrom(
      '# 标题',
      '## 小节',
      '一段普通正文，用来触发切块与重叠处理。',
      '另一段更长的正文内容，包含多个句子和标点符号，确保块长度足够。',
      '- 列表项一\n- 列表项二',
      '```\ncode block\nline two\n```',
      '',
      '短句',
    ),
    { maxLength: 14 },
  )
  .map((lines) => lines.join('\n'));

const isoDate = fc
  .integer({ min: Date.UTC(2000, 0, 1), max: Date.UTC(2999, 11, 31) })
  .map((value) => new Date(value).toISOString());

const noteArbitrary: fc.Arbitrary<Note> = fc
  .record({
    id: fc.string({ minLength: 1, maxLength: 24 }),
    title: fc.string({ maxLength: 30 }),
    status: fc.constantFrom('draft', 'cleaned', 'reviewed', 'published', 'withdrawn'),
    verdict: fc.constantFrom('supported', 'refuted', 'open'),
    tags: fc.array(fc.string({ maxLength: 12 }), { maxLength: 4 }),
    summary: fc.option(fc.string({ maxLength: 40 }), { nil: undefined }),
    sourceKind: fc.constantFrom('pdf', 'html', 'epub', 'markdown', 'manual'),
    sourcePath: fc.string({ maxLength: 40 }),
    sha256: fc.string({ maxLength: 64 }),
    importedAt: isoDate,
    cleaningMode: fc.constantFrom('fidelity', 'clean'),
    cleaningReport: fc.option(fc.string({ maxLength: 40 }), { nil: null }),
    cleaningCoverage: fc.option(
      fc.integer({ min: 0, max: 100 }).map((value) => value / 100),
      { nil: null },
    ),
    docId: fc.option(fc.string({ maxLength: 24 }), { nil: null }),
    publishedTitle: fc.option(fc.string({ maxLength: 24 }), { nil: null }),
    publishedAt: fc.option(isoDate, { nil: null }),
    contentHash: fc.option(fc.string({ maxLength: 64 }), { nil: null }),
    workspace: fc.string({ maxLength: 20 }),
    createdAt: isoDate,
    updatedAt: isoDate,
    body: fc.string({ maxLength: 160 }),
  })
  .map((raw) => {
    const note: Note = {
      id: raw.id,
      title: raw.title,
      status: raw.status,
      verdict: raw.verdict,
      tags: raw.tags,
      ...(raw.summary !== undefined ? { summary: raw.summary } : {}),
      source: {
        kind: raw.sourceKind,
        path: raw.sourcePath,
        sha256: raw.sha256,
        importedAt: raw.importedAt,
      },
      cleaning: {
        mode: raw.cleaningMode,
        report: raw.cleaningReport,
        coverage: raw.cleaningCoverage,
      },
      rag: {
        docId: raw.docId,
        publishedTitle: raw.publishedTitle,
        publishedAt: raw.publishedAt,
        contentHash: raw.contentHash,
        workspace: raw.workspace,
      },
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
      body: raw.body,
    };
    return note;
  });

test('parseMarkdownDocument：异形 Markdown 不抛错且结构确定', async () => {
  await fc.assert(
    fc.property(markdownSource, (source) => {
      const first = parseMarkdownDocument(source);
      const second = parseMarkdownDocument(source);
      expect(second).toEqual(first);
      expect(first.root.type).toBe('root');
      expect(Array.isArray(first.outline)).toBe(true);
      expect(Array.isArray(first.wikiLinks)).toBe(true);
      expect(Array.isArray(first.tags)).toBe(true);
      expect(Array.isArray(first.links)).toBe(true);
      for (const item of first.outline) {
        expect(item.depth).toBeGreaterThanOrEqual(1);
        expect(item.line).toBeGreaterThanOrEqual(1);
      }
      for (const link of first.links) {
        expect(link.url).toMatch(/^(https?:|mailto:)/i);
      }
    }),
    { seed: SEED, numRuns: 80 },
  );
});

test('chunkDocument：ordinal 连续、文本非空、位置在原文范围、ID/hash 确定', async () => {
  const input = fc.record({
    docId: fc.stringMatching(/^[a-z0-9-]{1,16}$/),
    noteId: fc.option(fc.string({ maxLength: 16 }), { nil: null }),
    title: fc.string({ maxLength: 24 }),
    text: chunkText,
  });
  await fc.assert(
    fc.property(input, (raw) => {
      const chunks = chunkDocument(raw);
      const again = chunkDocument(raw);
      expect(again).toEqual(chunks);
      chunks.forEach((chunk, index) => {
        expect(chunk.ordinal).toBe(index);
        expect(chunk.text.trim().length).toBeGreaterThan(0);
        expect(chunk.start).toBeGreaterThanOrEqual(0);
        expect(chunk.end).toBeLessThanOrEqual(raw.text.length);
        expect(chunk.start).toBeLessThanOrEqual(chunk.end);
        expect(chunk.id).toMatch(/^[0-9a-f]{16}$/);
        expect(chunk.hash).toMatch(/^[0-9a-f]{16}$/);
        expect(chunk.docId).toBe(raw.docId);
        expect(chunk.noteId).toBe(raw.noteId);
        expect(chunk.title).toBe(raw.title);
      });
    }),
    { seed: SEED, numRuns: 60 },
  );
});

test('locateSnippet：不抛错、命中区间合法、正文包含非空片段时必命中', async () => {
  const bodyArb = fc.string({ maxLength: 180 });
  await fc.assert(
    fc.property(bodyArb, fc.string({ maxLength: 90 }), (body, snippet) => {
      const location = locateSnippet(body, snippet);
      if (location !== null) {
        expect(location.start).toBeGreaterThanOrEqual(0);
        expect(location.end).toBeGreaterThan(location.start);
        expect(location.end).toBeLessThanOrEqual(body.length);
      }
    }),
    { seed: SEED, numRuns: 100 },
  );

  const snippetInBody = fc
    .tuple(fc.string({ maxLength: 160 }), fc.nat({ max: 160 }), fc.nat({ max: 160 }))
    .map(([body, a, b]) => {
      const start = Math.min(a, body.length);
      const end = Math.min(Math.max(start, b), body.length);
      return { body, snippet: body.slice(start, end) };
    })
    .filter(({ snippet }) => locateSnippet(snippet, snippet) !== null);

  await fc.assert(
    fc.property(snippetInBody, ({ body, snippet }) => {
      const location = locateSnippet(body, snippet);
      expect(location).not.toBeNull();
      if (location) {
        expect(location.start).toBeGreaterThanOrEqual(0);
        expect(location.end).toBeLessThanOrEqual(body.length);
      }
    }),
    { seed: SEED, numRuns: 80 },
  );

  await fc.assert(
    fc.property(
      fc.string({ maxLength: 160 }),
      fc.constantFrom('', '   ', '\n\t'),
      (body, blank) => {
        expect(locateSnippet(body, blank)).toBeNull();
      },
    ),
    { seed: SEED, numRuns: 30 },
  );
});

test('parseNote ∘ serializeNote：有效 Note 往返深等', async () => {
  await fc.assert(
    fc.property(noteArbitrary, (note) => {
      const raw = serializeNote(note);
      const parsed = parseNote(raw);
      expect(parsed).toEqual(note);
    }),
    { seed: SEED, numRuns: 60 },
  );
});
