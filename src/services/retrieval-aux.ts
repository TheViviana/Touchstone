import { scoreAuxiliaryCandidates, selectAuxiliaryHits } from '@kernel';
import type { AuxiliaryHitCandidate, FusedHit, RagChunk, RagHit } from '@kernel';
import type { KeywordIndexPort } from '@ports';

/** 辅助上下文单独预算上限（ADR 0077）：不超过 settings.budgetChars，也不超过该合理上限。 */
export const AUX_BUDGET_CHARS = 5400;
/** 多面问法每个额外查询变体追加的辅助预算（ADR 0078）。 */
export const AUX_ASPECT_BUDGET_CHARS = 800;
/** 多面问法辅助预算硬上限（ADR 0078）。 */
export const AUX_BUDGET_MAX_CHARS = 7000;

/**
 * 辅助上下文有效预算（ADR 0078）：单面问法保持 min(budgetChars, 5400)；
 * 多面问法按变体数每个额外变体追加 800 字，最多 7000 字，用于覆盖各子面的证据块。
 */
export function auxiliaryBudgetChars(budgetChars: number, variantCount: number): number {
  const base = Math.min(budgetChars, AUX_BUDGET_CHARS);
  const extra = Math.max(0, Math.max(1, variantCount) - 1) * AUX_ASPECT_BUDGET_CHARS;
  return Math.min(base + extra, AUX_BUDGET_MAX_CHARS);
}

export interface AuxiliaryRankState {
  queryTokens: readonly string[];
  idf: ReadonlyMap<string, number>;
  vectorMax: number;
  bm25Max: number;
  docNorm: ReadonlyMap<string, number>;
}

export interface AuxiliaryBuildInput {
  chunks: readonly RagChunk[];
  byId: ReadonlyMap<string, RagChunk>;
  byDoc: ReadonlyMap<string, readonly RagChunk[]>;
  positions: ReadonlyMap<string, number>;
  vectors: Float32Array;
  dim: number;
  ranked: readonly FusedHit[];
  state: AuxiliaryRankState;
  primaryQuery: string;
  primaryVector: readonly number[];
  keyword: KeywordIndexPort;
  minScore: number;
  budgetChars: number;
  mainHits: readonly RagHit[];
  /** 查询计划产生的变体总数（含主查询）；>1 时按 ADR 0078 扩展辅助预算。 */
  variantCount?: number;
}

const REASON_QUERY = /(?<!为)(?:为什么|为何|原因)|\bwhy\b/i;
const METHOD_QUERY = /(?:方式|方法|办法|途径)/;

/**
 * 构造辅助上下文块（ADR 0072）：候选池内用快排现有分数，池外同文档块按同口径补算真实分数；
 * 仅从主命中已覆盖文档取块，不影响 hits 的 topK 文档覆盖语义。
 */
export function buildAuxiliaryHits(input: AuxiliaryBuildInput): RagHit[] {
  const candidates = new Map<string, AuxiliaryHitCandidate>(
    input.ranked.map((hit) => [hit.id, { score: hit.score, sources: hit.sources }]),
  );
  const mainDocs = new Set<string>();
  for (const hit of input.mainHits) {
    const chunk = input.byId.get(hit.chunk_id);
    if (chunk) mainDocs.add(chunk.docId);
  }
  const extras: RagChunk[] = [];
  for (const docId of mainDocs) {
    for (const chunk of input.byDoc.get(docId) ?? []) {
      if (!candidates.has(chunk.id)) extras.push(chunk);
    }
  }
  if (extras.length > 0) {
    const bm25Scores = new Map<string, number>();
    for (const hit of input.keyword.search(input.primaryQuery, input.chunks.length)) {
      bm25Scores.set(hit.chunk.id, hit.score);
    }
    const scored = scoreAuxiliaryCandidates({
      chunks: extras,
      positions: input.positions,
      vectors: input.vectors,
      dim: input.dim,
      queryVector: input.primaryVector,
      queryTokens: input.state.queryTokens,
      idf: input.state.idf,
      bm25Scores,
      vectorMax: input.state.vectorMax,
      bm25Max: input.state.bm25Max,
      docNorm: input.state.docNorm,
    });
    for (const [id, candidate] of scored) candidates.set(id, candidate);
  }
  return selectAuxiliaryHits({
    mainHits: input.mainHits,
    byId: input.byId,
    byDoc: input.byDoc,
    candidates,
    minScore: input.minScore,
    budgetChars: auxiliaryBudgetChars(input.budgetChars, input.variantCount ?? 1),
    usedChars: 0,
    fallbackSections: (input.variantCount ?? 1) > 1,
    reasonIntent: REASON_QUERY.test(input.primaryQuery),
    methodIntent: METHOD_QUERY.test(input.primaryQuery),
  });
}
