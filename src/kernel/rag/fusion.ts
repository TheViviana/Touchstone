export type FusionSource = 'bm25' | 'vector' | 'rerank';

export interface RankedItem {
  id: string;
  score?: number;
}

export interface RankedList {
  source: FusionSource;
  items: readonly RankedItem[];
}

export interface FusedHit {
  id: string;
  score: number;
  sources: FusionSource[];
  /** 各来源的分数，供可观测输出与重排回退。 */
  sourceScores: Partial<Record<FusionSource, number>>;
}

export const RRF_K = 60;

/**
 * Reciprocal Rank Fusion：每个来源只按名次计分（与原始分数量纲无关），
 * 同分按 id 字典序稳定排序；同一来源内重复 id 只取首次出现。
 */
export function rrfFuse(lists: readonly RankedList[], k = RRF_K): FusedHit[] {
  const accumulator = new Map<string, FusedHit>();
  for (const list of lists) {
    const seen = new Set<string>();
    let rank = 0;
    for (const item of list.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      rank += 1;
      const contribution = 1 / (k + rank);
      const existing = accumulator.get(item.id);
      if (existing) {
        existing.score += contribution;
        if (!existing.sources.includes(list.source)) existing.sources.push(list.source);
        if (typeof item.score === 'number') existing.sourceScores[list.source] = item.score;
      } else {
        accumulator.set(item.id, {
          id: item.id,
          score: contribution,
          sources: [list.source],
          sourceScores: typeof item.score === 'number' ? { [list.source]: item.score } : {},
        });
      }
    }
  }
  return [...accumulator.values()].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

/**
 * 双路候选平衡并集：BM25 与向量名次交替取，避免某一路长尾挤掉另一路的高分候选。
 * 相同 id 只保留首次出现，结果数量不超过 limit。
 */
export function balancedUnion(
  first: readonly string[],
  second: readonly string[],
  limit: number,
): string[] {
  if (limit <= 0) return [];
  const ids: string[] = [];
  const seen = new Set<string>();
  const max = Math.max(first.length, second.length);
  for (let rank = 0; rank < max && ids.length < limit; rank += 1) {
    for (const id of [first[rank], second[rank]]) {
      if (id === undefined || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
      if (ids.length >= limit) break;
    }
  }
  return ids;
}

/** 重排结果覆盖融合顺序：保留 RRF 作为回退与来源标记。 */
export function applyRerank(
  fused: readonly FusedHit[],
  reranked: ReadonlyArray<{ id: string; score: number }>,
): FusedHit[] {
  if (reranked.length === 0) return [...fused];
  const byId = new Map(fused.map((hit) => [hit.id, hit]));
  const ordered: FusedHit[] = [];
  const used = new Set<string>();
  for (const item of [...reranked].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))) {
    const hit = byId.get(item.id);
    if (!hit || used.has(item.id)) continue;
    used.add(item.id);
    ordered.push({
      ...hit,
      score: item.score,
      sources: hit.sources.includes('rerank') ? hit.sources : [...hit.sources, 'rerank'],
      sourceScores: { ...hit.sourceScores, rerank: item.score },
    });
  }
  for (const hit of fused) {
    if (!used.has(hit.id)) ordered.push(hit);
  }
  return ordered;
}
