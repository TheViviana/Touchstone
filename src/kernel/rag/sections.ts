import { createBm25Index, searchBm25 } from './bm25';
import type { Bm25Index } from './bm25';
import type { RagChunk } from './types';

/** 章节级补充索引：文档级（level=1，整篇文档）与二级章节（level=2，父路径）两类粗粒度节点。 */
export interface RagSection {
  key: string;
  docId: string;
  title: string;
  section: string;
  level: 1 | 2;
  /** 子块在 chunks 数组中的下标（顺序稳定）。 */
  children: number[];
  vector: number[];
  /** BM25 文本：标题 + 章节 + 子章节路径列表（不含正文，避免长章节被长度归一秒杀）。 */
  text: string;
}

export interface SectionIndex {
  sections: RagSection[];
  bm25: Bm25Index;
  byKey: Map<string, RagSection>;
}

function parentPath(section: string): string {
  return section.split(' / ').slice(0, 2).join(' / ');
}

function normalize(vector: readonly number[]): number[] {
  let norm = 0;
  for (const value of vector) norm += value * value;
  const length = Math.sqrt(norm);
  if (length === 0) return vector.slice();
  return vector.map((value) => value / length);
}

function dotAt(
  vectors: Float32Array,
  offset: number,
  query: readonly number[],
  dim: number,
): number {
  let sum = 0;
  for (let index = 0; index < dim; index += 1) {
    sum += (vectors[offset + index] ?? 0) * (query[index] ?? 0);
  }
  return sum;
}

interface DraftSection {
  key: string;
  docId: string;
  title: string;
  section: string;
  level: 1 | 2;
  children: number[];
  sums: number[];
  subsections: string[];
  seenSubsections: Set<string>;
}

/** 从块与已归一化向量聚合章节索引：文档级 + 二级章节均值向量；纯函数，确定性顺序。 */
export function buildSectionIndex(
  chunks: readonly RagChunk[],
  vectors: Float32Array,
  dim: number,
): SectionIndex {
  const drafts = new Map<string, DraftSection>();
  const ensure = (key: string, chunk: RagChunk, level: 1 | 2, section: string): DraftSection => {
    let draft = drafts.get(key);
    if (!draft) {
      draft = {
        key,
        docId: chunk.docId,
        title: chunk.title,
        section,
        level,
        children: [],
        sums: Array.from({ length: dim }, () => 0),
        subsections: [],
        seenSubsections: new Set<string>(),
      };
      drafts.set(key, draft);
    }
    return draft;
  };

  for (let index = 0; index < chunks.length; index += 1) {
    const chunk = chunks[index]!;
    const parent = parentPath(chunk.section);
    const nodes: Array<{ key: string; level: 1 | 2; section: string }> = [
      { key: `${chunk.docId}::doc`, level: 1, section: chunk.title },
      { key: `${chunk.docId}::p2::${parent}`, level: 2, section: parent },
    ];
    for (const node of nodes) {
      const draft = ensure(node.key, chunk, node.level, node.section);
      draft.children.push(index);
      if (!draft.seenSubsections.has(chunk.section)) {
        draft.seenSubsections.add(chunk.section);
        draft.subsections.push(chunk.section);
      }
      const base = index * dim;
      for (let position = 0; position < dim; position += 1) {
        draft.sums[position] = (draft.sums[position] ?? 0) + (vectors[base + position] ?? 0);
      }
    }
  }

  const sections: RagSection[] = [...drafts.values()].map((draft) => ({
    key: draft.key,
    docId: draft.docId,
    title: draft.title,
    section: draft.section,
    level: draft.level,
    children: draft.children,
    vector: normalize(draft.sums),
    text: `${draft.title}\n${draft.section}\n${draft.subsections.slice(0, 40).join(' | ')}`,
  }));
  const bm25 = createBm25Index(
    sections.map((section, ordinal) => ({
      id: section.key,
      docId: section.docId,
      noteId: null,
      title: section.title,
      section: section.section,
      text: section.text,
      start: 0,
      end: section.text.length,
      ordinal,
      hash: section.key,
    })),
  );
  return { sections, bm25, byKey: new Map(sections.map((section) => [section.key, section])) };
}

export interface SectionHit {
  section: RagSection;
  score: number;
}

/**
 * 粗粒度章节检索：章节 BM25 与章节质心向量按名次融合（BM25 权重 1.5、向量 1），
 * 返回最相关的 topK 个章节用于子块补充。
 */
export function searchSectionIndex(
  index: SectionIndex,
  query: string,
  queryVector: readonly number[],
  topK = 8,
): SectionHit[] {
  const limit = Math.max(1, topK * 2);
  const bm25Ids = searchBm25(index.bm25, query, limit).map((hit) => hit.chunk.id);
  const vectorHits = index.sections
    .map((section) => ({
      section,
      score: section.vector.reduce(
        (sum, value, position) => sum + value * (queryVector[position] ?? 0),
        0,
      ),
    }))
    .sort((a, b) => b.score - a.score || a.section.key.localeCompare(b.section.key))
    .slice(0, limit);
  const scores = new Map<string, number>();
  bm25Ids.forEach((key, rank) => {
    scores.set(key, (scores.get(key) ?? 0) + 1.5 / (60 + rank + 1));
  });
  vectorHits.forEach(({ section }, rank) => {
    scores.set(section.key, (scores.get(section.key) ?? 0) + 1 / (60 + rank + 1));
  });
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, Math.max(0, topK))
    .map(([key, score]) => ({ section: index.byKey.get(key)!, score }));
}

/** 章节子块按查询向量余弦取前 limit 个；返回块下标。 */
export function rankSectionChildren(
  section: RagSection,
  vectors: Float32Array,
  dim: number,
  queryVector: readonly number[],
  limit: number,
): number[] {
  const capped = Math.max(0, limit);
  return section.children
    .slice()
    .sort((a, b) => {
      const delta =
        dotAt(vectors, b * dim, queryVector, dim) - dotAt(vectors, a * dim, queryVector, dim);
      return delta !== 0 ? delta : a - b;
    })
    .slice(0, capped);
}
