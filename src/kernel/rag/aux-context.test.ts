// REG-036：辅助上下文每篇至多两块、次块章节多样，按首块候选分轮转预算且不改 hits 语义。
import { expect, test } from 'vitest';
import type { RagChunk, RagHit } from './types';
import { selectAuxiliaryHits, type AuxiliaryHitCandidate } from './aux-select';

function chunk(
  id: string,
  docId: string,
  section: string,
  ordinal: number,
  text: string,
): RagChunk {
  return {
    id,
    docId,
    noteId: null,
    title: `${docId}.md`,
    section,
    text,
    start: 0,
    end: text.length,
    ordinal,
    hash: id,
  };
}

function hitOf(chunkItem: RagChunk, score: number): RagHit {
  return {
    doc: chunkItem.title,
    chunk_id: chunkItem.id,
    text: chunkItem.text,
    score,
    rr_score: score,
    section: chunkItem.section,
  };
}

function inputOf(
  chunks: RagChunk[],
  mainScores: Record<string, number>,
  candidateScores: Record<string, number>,
  budgetChars: number,
  fallbackSections = false,
) {
  const byId = new Map(chunks.map((item) => [item.id, item]));
  const byDoc = new Map<string, RagChunk[]>();
  for (const item of chunks) {
    const list = byDoc.get(item.docId);
    if (list) list.push(item);
    else byDoc.set(item.docId, [item]);
  }
  const mainIds = Object.keys(mainScores);
  const candidates = new Map<string, AuxiliaryHitCandidate>(
    Object.entries(candidateScores).map(([id, score]) => [id, { score }]),
  );
  return {
    mainHits: mainIds.map((id) => hitOf(byId.get(id)!, mainScores[id]!)),
    byId,
    byDoc,
    candidates,
    minScore: 0.18,
    budgetChars,
    usedChars: 0,
    fallbackSections,
  };
}

test('辅助上下文：每篇首块保留同章节相邻优先，次块优先跨章节最高分，且每篇至多两块', () => {
  const chunks = [
    chunk('a0', 'doc-a', 'S1', 0, '主块A'),
    chunk('a1', 'doc-a', 'S1', 1, '相邻A'),
    chunk('a2', 'doc-a', 'S2', 2, '高分A'),
    chunk('a3', 'doc-a', 'S3', 3, '低分A'),
    chunk('b0', 'doc-b', 'S1', 0, '主块B'),
    chunk('b1', 'doc-b', 'S2', 1, '高分B'),
  ];
  const aux = selectAuxiliaryHits(
    inputOf(chunks, { a0: 0.9, b0: 0.8 }, { a1: 0.8, a2: 0.95, a3: 0.7, b1: 0.75 }, 500),
  );
  expect(aux.map((item) => item.chunk_id)).toEqual(['a1', 'a2', 'b1']);
  expect(aux.map((item) => item.section)).toEqual(['S1', 'S2', 'S2']);
});

test('辅助上下文：按首块候选分排列文档并轮转分配预算，输出仍按主命中顺序稳定', () => {
  const chunks = [
    chunk('b0', 'doc-b', 'S1', 0, '主块B'),
    chunk('b1', 'doc-b', 'S2', 1, '补充B12345'),
    chunk('a0', 'doc-a', 'S1', 0, '主块A'),
    chunk('a1', 'doc-a', 'S1', 1, '相邻A12345'),
    chunk('a2', 'doc-a', 'S2', 2, '次块A12345'),
    chunk('c0', 'doc-c', 'S1', 0, '主块C'),
    chunk('c1', 'doc-c', 'S2', 1, '补充C12345'),
  ];
  const aux = selectAuxiliaryHits(
    inputOf(chunks, { b0: 0.9, a0: 0.89, c0: 0.88 }, { b1: 0.8, a1: 0.95, a2: 0.94, c1: 0.7 }, 20),
  );
  // 文档优先级 A(.95) > B(.8) > C(.7)；首轮先分给 A 与 B，A 的次块虽 0.94 也不抢 B 的首块预算。
  expect(aux.map((item) => item.chunk_id)).toEqual(['b1', 'a1']);
  expect(aux.reduce((sum, item) => sum + item.text.length, 0)).toBeLessThanOrEqual(20);
});

test('辅助上下文：预算跳过放不下的块，不选非入选文档且不重复主命中', () => {
  const chunks = [
    chunk('a0', 'doc-a', 'S1', 0, '主块A'),
    chunk('a1', 'doc-a', 'S1', 1, '甲'.repeat(100)),
    chunk('a2', 'doc-a', 'S2', 2, '次块A'),
    chunk('b0', 'doc-b', 'S1', 0, '主块B'),
    chunk('b1', 'doc-b', 'S2', 1, '补充B'),
    chunk('c0', 'doc-c', 'S1', 0, '无关C'),
  ];
  const aux = selectAuxiliaryHits(
    inputOf(chunks, { a0: 0.9, b0: 0.8 }, { a1: 0.95, a2: 0.8, b1: 0.7, c0: 0.99 }, 10),
  );
  expect(aux.map((item) => item.chunk_id)).toEqual(['a2', 'b1']);
  expect(aux.reduce((sum, item) => sum + item.text.length, 0)).toBeLessThanOrEqual(10);
  expect(aux.some((item) => item.chunk_id === 'c0' || item.chunk_id === 'a0')).toBe(false);
});

test('辅助上下文：次块预选放不下时在未覆盖章节内兜底，不取同章节高分块', () => {
  const chunks = [
    chunk('a0', 'doc-a', 'S1', 0, '主块A'),
    chunk('a1', 'doc-a', 'S1', 1, '相邻A'),
    chunk('a2', 'doc-a', 'S2', 2, '甲'.repeat(20)),
    chunk('a3', 'doc-a', 'S3', 3, '兜底A'),
    chunk('a4', 'doc-a', 'S1', 4, '同章高分块'),
  ];
  const aux = selectAuxiliaryHits(
    inputOf(chunks, { a0: 0.9 }, { a1: 0.8, a2: 0.9, a3: 0.7, a4: 0.85 }, 10, true),
  );
  expect(aux.map((item) => item.chunk_id)).toEqual(['a1', 'a3']);
  expect(aux.map((item) => item.section)).toEqual(['S1', 'S3']);
  expect(aux.reduce((sum, item) => sum + item.text.length, 0)).toBeLessThanOrEqual(10);
  expect(aux.some((item) => item.chunk_id === 'a4')).toBe(false);
  const singleAspect = selectAuxiliaryHits(
    inputOf(chunks, { a0: 0.9 }, { a1: 0.8, a2: 0.9, a3: 0.7, a4: 0.85 }, 10),
  );
  expect(singleAspect.map((item) => item.chunk_id)).toEqual(['a1']);
});

test('辅助上下文：原因追问优先取明显更相关的原因小节开头两块并优先分配预算', () => {
  const chunks = [
    chunk('a0', 'doc-a', 'S1', 0, '主块A'),
    chunk('a1', 'doc-a', 'S1', 1, '相邻A'),
    chunk('w0', 'doc-a', 'Why Write Small CLs?', 2, '原因开头'),
    chunk('w1', 'doc-a', 'Why Write Small CLs?', 3, '原因继续'),
    chunk('w2', 'doc-a', 'Why Write Small CLs?', 4, '原因尾部'),
    chunk('o0', 'doc-a', 'S3', 5, '其他章节'),
    chunk('b0', 'doc-b', 'S1', 0, '主块B'),
    chunk('b1', 'doc-b', 'S2', 1, '补充B'),
  ];
  const base = inputOf(
    chunks,
    { a0: 0.9, b0: 0.8 },
    { a1: 0.5, w0: 0.6, w1: 0.62, w2: 0.7, o0: 0.55, b1: 0.95 },
    1000,
  );
  const opened = selectAuxiliaryHits({ ...base, reasonIntent: true });
  expect(opened.filter((item) => item.doc === 'doc-a.md').map((item) => item.chunk_id)).toEqual([
    'w0',
    'w1',
  ]);
  const notReason = selectAuxiliaryHits(base);
  expect(notReason.filter((item) => item.doc === 'doc-a.md').map((item) => item.chunk_id)).toEqual([
    'a1',
    'w2',
  ]);
  const tight = selectAuxiliaryHits({ ...base, budgetChars: 6, reasonIntent: true });
  expect(tight.map((item) => item.chunk_id)).toEqual(['w0']);
});

// REG-039：方式追问且主命中是章节开头时取同章节后续窗口，并优先分配预算（ADR 0080）。
test('辅助上下文：方式追问且主命中是章节开头时取同章节后续两块，延续更弱时保持原选择', () => {
  const chunks = [
    chunk('a0', 'doc-a', 'S1', 0, '主块A'),
    chunk('a1', 'doc-a', 'S1', 1, '相邻A'),
    chunk('a2', 'doc-a', 'S1', 2, '关键句A'),
    chunk('a3', 'doc-a', 'S2', 3, '跨章节A'),
    chunk('b0', 'doc-b', 'S1', 0, '主块B'),
    chunk('b1', 'doc-b', 'S2', 1, '补充B'),
  ];
  const strong = inputOf(
    chunks,
    { a0: 0.9, b0: 0.8 },
    { a1: 0.6, a2: 0.65, a3: 0.95, b1: 0.5 },
    1000,
  );
  const opened = selectAuxiliaryHits({ ...strong, methodIntent: true });
  expect(opened.filter((item) => item.doc === 'doc-a.md').map((item) => item.chunk_id)).toEqual([
    'a1',
    'a2',
  ]);
  const noIntent = selectAuxiliaryHits(strong);
  expect(noIntent.filter((item) => item.doc === 'doc-a.md').map((item) => item.chunk_id)).toEqual([
    'a1',
    'a3',
  ]);
  const weakContinue = inputOf(
    chunks,
    { a0: 0.9, b0: 0.8 },
    { a1: 0.6, a2: 0.55, a3: 0.95, b1: 0.5 },
    1000,
  );
  expect(
    selectAuxiliaryHits({ ...weakContinue, methodIntent: true })
      .filter((item) => item.doc === 'doc-a.md')
      .map((item) => item.chunk_id),
  ).toEqual(['a1', 'a3']);
  const tightChunks = [
    chunk('a0', 'doc-a', 'S1', 0, '主A'),
    chunk('a1', 'doc-a', 'S1', 1, '延A'),
    chunk('a2', 'doc-a', 'S1', 2, '句A'),
    chunk('b0', 'doc-b', 'S1', 0, '主B'),
    chunk('b1', 'doc-b', 'S2', 1, '补充B呀'),
  ];
  const tight = inputOf(tightChunks, { a0: 0.9, b0: 0.8 }, { a1: 0.5, a2: 0.8, b1: 0.95 }, 5);
  expect(
    selectAuxiliaryHits({ ...tight, methodIntent: true }).map((item) => item.chunk_id),
  ).toEqual(['a1', 'a2']);
  expect(selectAuxiliaryHits(tight).map((item) => item.chunk_id)).toEqual(['b1']);
});
