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

/** 快排特征权重：和为 1，分数天然落在 0..1，可直接和 minScore 比较。 */
export const FAST_WEIGHTS = {
  rrf: 0.05,
  vector: 0.4,
  bm25: 0.05,
  title: 0.2,
  section: 0.27,
  docPrior: 0.03,
} as const;

/** 快排地板：低于该分的块不进上下文，替代「minScore=0 时任何命中都能进」。 */
export const FAST_FLOOR = 0.18;

/**
 * 跨脚本候选的标定系数：当查询与候选块脚本不一致（中文 query 对拉丁为主块或反向）时，
 * 词面特征（bm25/title/section）结构性为 0，只用 vector/rrf/docPrior 归一后乘以该系数，
 * 避免跨语言候选被 0 词面分压低，同时不无限抬高（A/B 选参，见 ADR 0073）。
 */
export const CROSS_SCRIPT_SCALE = 0.75;

/** 跨脚本时仍可用的通道权重和（vector + rrf + docPrior）。 */
export const CROSS_SCRIPT_AVAILABLE_WEIGHT =
  FAST_WEIGHTS.vector + FAST_WEIGHTS.rrf + FAST_WEIGHTS.docPrior;

export interface FastFeature {
  id: string;
  /** RRF 名次分（已按候选集最大值归一化）：保住「两路都命中」的稳健性。 */
  rrf?: number;
  /** 余弦相似度，已按候选集最大值归一化到 0..1。 */
  vector?: number;
  /** BM25 原始分，已按候选集最大值归一化到 0..1。 */
  bm25?: number;
  /** 查询词项在标题上的 idf 加权覆盖率 0..1。 */
  title?: number;
  /** 查询词项在章节路径上的 idf 加权覆盖率 0..1。 */
  section?: number;
  /** 同文档候选块的聚合强度（按全库最大值归一化）0..1。 */
  docPrior?: number;
  /** 查询与候选块脚本不一致时，仅用可用通道重归一；同语言候选不设置。 */
  crossScript?: boolean;
}

function clamp01(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * 确定性特征融合（快排）：把向量相似、BM25、标题/章节词项覆盖与同文档先验
 * 加权成一个 0..1 的分数，不依赖重排模型，也不混用原始分数量纲。
 * 同分按 id 字典序稳定排序，便于回归对比。
 */
export function fastFuse(features: readonly FastFeature[]): FusedHit[] {
  const hits: FusedHit[] = features.map((feature) => {
    const rrf = clamp01(feature.rrf);
    const vector = clamp01(feature.vector);
    const bm25 = clamp01(feature.bm25);
    const title = clamp01(feature.title);
    const section = clamp01(feature.section);
    const docPrior = clamp01(feature.docPrior);
    const score = feature.crossScript
      ? ((FAST_WEIGHTS.rrf * rrf +
          FAST_WEIGHTS.vector * vector +
          FAST_WEIGHTS.docPrior * docPrior) /
          CROSS_SCRIPT_AVAILABLE_WEIGHT) *
        CROSS_SCRIPT_SCALE
      : FAST_WEIGHTS.rrf * rrf +
        FAST_WEIGHTS.vector * vector +
        FAST_WEIGHTS.bm25 * bm25 +
        FAST_WEIGHTS.title * title +
        FAST_WEIGHTS.section * section +
        FAST_WEIGHTS.docPrior * docPrior;
    const sources: FusionSource[] = [];
    if (vector > 0) sources.push('vector');
    if (bm25 > 0) sources.push('bm25');
    const sourceScores: Partial<Record<FusionSource, number>> = {};
    if (vector > 0) sourceScores.vector = vector;
    if (bm25 > 0) sourceScores.bm25 = bm25;
    return {
      id: feature.id,
      score: Number(score.toFixed(6)),
      sources,
      sourceScores,
    };
  });
  return hits.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

/** 按候选集最大值归一化；全 0 或空集时全部记 0，负分截断。 */
export function normalizeByMax(scores: ReadonlyMap<string, number>): Map<string, number> {
  let max = 0;
  for (const value of scores.values()) {
    if (value > max) max = value;
  }
  const normalized = new Map<string, number>();
  for (const [id, value] of scores) {
    normalized.set(id, max <= 0 ? 0 : Math.max(0, value) / max);
  }
  return normalized;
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
