import {
  TouchstoneError,
  assembleContext,
  assembleRerankedContext,
  balancedUnion,
  buildSectionIndex,
  chunkIndexText,
  decideAbstain,
  planQueryVariants,
  rankSectionChildren,
  rrfFuse,
  searchSectionIndex,
} from '@kernel';
import type { FusedHit, QueryVariant, RagChunk, SectionIndex } from '@kernel';
import type {
  EmbeddingPort,
  KeywordIndexPort,
  RerankPort,
  RetrievalOutcome,
  RetrievalSettings,
  VectorIndexPort,
} from '@ports';

export interface RetrievalServiceDeps {
  embedding: EmbeddingPort;
  vectorIndex: VectorIndexPort;
  keyword: KeywordIndexPort;
  rerank?: RerankPort;
  settings: () => RetrievalSettings;
  engine?: () => 'builtin' | 'external' | 'off';
  model?: string;
  now?: () => number;
}

const SUPPLEMENT_WINDOW = {
  mergeAdjacent: true,
  expandRadius: 1,
  expandMinScore: 0.9,
  expandMaxExtraChars: 1600,
};
const SUPPLEMENT_TOP_SECTIONS = 8;
const SUPPLEMENT_LEVEL1_CHILDREN = 16;
const SUPPLEMENT_LEVEL2_CHILDREN = 4;
const SUPPLEMENT_MAX_CANDIDATES = 80;
const SUPPLEMENT_SCORE_WEIGHT = 0.9;
const SUPPLEMENT_TRIGGER_SCORE = 0.6;

interface ChunkCache {
  fp: string;
  chunks: RagChunk[];
  byId: Map<string, RagChunk>;
  vectors: Float32Array;
  dim: number;
  sections?: SectionIndex;
}

interface QueryRun {
  variant: QueryVariant;
  queryVector: number[];
  candidateIds: string[];
}

function normalize(vector: number[]): number[] {
  let norm = 0;
  for (const value of vector) norm += value * value;
  const length = Math.sqrt(norm);
  if (length === 0) return vector.slice();
  return vector.map((value) => value / length);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function outcomeOf(
  query: string,
  started: number,
  reason: RetrievalOutcome['abstain_reason'],
  warnings: string[] = [],
): RetrievalOutcome {
  return {
    query,
    hits: [],
    no_evidence: true,
    abstain_reason: reason,
    warnings,
    elapsedMs: (globalThis.performance?.now() ?? Date.now()) - started,
    trace: [],
  };
}

function withRerankScore(id: string, base: FusedHit | undefined, score: number): FusedHit {
  const sources = base?.sources ?? [];
  return {
    id,
    score,
    sources: sources.includes('rerank') ? [...sources] : [...sources, 'rerank'],
    sourceScores: { ...(base?.sourceScores ?? {}), rerank: score },
  };
}

function maxScoreOf(scores: ReadonlyMap<string, number>): number {
  let best = 0;
  for (const score of scores.values()) {
    if (score > best) best = score;
  }
  return best;
}

export type RetrievalSearch = (
  query: string,
  options?: { topK?: number },
) => Promise<RetrievalOutcome>;

/**
 * 检索主链路：多面查询拆分子查询 → 双路召回（主查询 2×pool 重排池、子查询 pool 池）
 * → 可选重排（按子查询取最高分合并）→ 多面/低分时章节补充重排（0.9 权重）
 * → 阈值/abstain → 相邻块合并扩展与预算拼装。
 */
export function createRetrievalSearch(deps: RetrievalServiceDeps): RetrievalSearch {
  const now = deps.now ?? (() => globalThis.performance?.now() ?? Date.now());
  let cache: ChunkCache | null = null;

  async function ensureCache(fp: string): Promise<ChunkCache | null> {
    if (cache && cache.fp === fp) return cache;
    const data = await deps.vectorIndex.load();
    if (!data) return null;
    deps.keyword.build(data.chunks);
    cache = {
      fp,
      chunks: data.chunks,
      byId: new Map(data.chunks.map((chunk) => [chunk.id, chunk])),
      vectors: data.vectors,
      dim: data.manifest.dim,
    };
    return cache;
  }

  function sectionsOf(current: ChunkCache): SectionIndex | null {
    if (current.dim <= 0 || current.vectors.length < current.chunks.length * current.dim) {
      return null;
    }
    if (!current.sections) {
      current.sections = buildSectionIndex(current.chunks, current.vectors, current.dim);
    }
    return current.sections;
  }

  async function scoreDocuments(
    query: string,
    ids: readonly string[],
    documents: string[],
  ): Promise<Map<string, number> | null> {
    if (!deps.rerank || ids.length === 0) return new Map();
    const reranked = await deps.rerank.rerank({
      query,
      documents,
      topN: documents.length,
    });
    if (reranked === null) return null;
    const scores = new Map<string, number>();
    for (const item of reranked) {
      const id = ids[item.index];
      if (!id) continue;
      const previous = scores.get(id);
      if (previous === undefined || item.score > previous) scores.set(id, item.score);
    }
    return scores.size === 0 && ids.length > 0 ? null : scores;
  }

  async function supplementScores(
    current: ChunkCache,
    runs: readonly QueryRun[],
    rerankScores: Map<string, number>,
    warnings: string[],
  ): Promise<void> {
    const sections = sectionsOf(current);
    if (!sections) return;
    const targeted = runs.filter((run) => !run.variant.primary);
    const targets = targeted.length > 0 ? targeted : runs;
    const candidateIds: string[] = [];
    const seen = new Set<string>();
    for (const run of targets) {
      const hits = searchSectionIndex(
        sections,
        run.variant.query,
        run.queryVector,
        SUPPLEMENT_TOP_SECTIONS,
      );
      for (const { section } of hits) {
        const limit = section.level === 1 ? SUPPLEMENT_LEVEL1_CHILDREN : SUPPLEMENT_LEVEL2_CHILDREN;
        for (const index of rankSectionChildren(
          section,
          current.vectors,
          current.dim,
          run.queryVector,
          limit,
        )) {
          const chunk = current.chunks[index];
          if (!chunk || seen.has(chunk.id)) continue;
          seen.add(chunk.id);
          candidateIds.push(chunk.id);
          if (candidateIds.length >= SUPPLEMENT_MAX_CANDIDATES) break;
        }
        if (candidateIds.length >= SUPPLEMENT_MAX_CANDIDATES) break;
      }
      if (candidateIds.length >= SUPPLEMENT_MAX_CANDIDATES) break;
    }
    if (candidateIds.length === 0) return;
    const documents = candidateIds.map((id) => chunkIndexText(current.byId.get(id)!));
    for (const run of targets) {
      try {
        const scores = await scoreDocuments(run.variant.query, candidateIds, documents);
        if (scores === null) continue;
        for (const [id, score] of scores) {
          const adjusted = score * SUPPLEMENT_SCORE_WEIGHT;
          if (adjusted > (rerankScores.get(id) ?? Number.NEGATIVE_INFINITY)) {
            rerankScores.set(id, adjusted);
          }
        }
      } catch (error) {
        warnings.push(`章节补充重排失败，已忽略：${messageOf(error)}`);
      }
    }
  }

  async function search(query: string, options?: { topK?: number }): Promise<RetrievalOutcome> {
    const started = now();
    const trimmed = query.trim();
    const settings = deps.settings();
    if (deps.engine?.() === 'off') return outcomeOf(trimmed, started, 'engine-off');
    if (trimmed === '') return outcomeOf(trimmed, started, 'no-hit');

    const status = await deps.vectorIndex.status();
    if (status.chunks === 0) return outcomeOf(trimmed, started, 'empty-index');
    const current = await ensureCache(status.loadedFp || status.strategy);
    if (!current || current.chunks.length === 0) return outcomeOf(trimmed, started, 'empty-index');

    const variants = planQueryVariants(trimmed, Math.max(1, settings.maxSubQueries));
    const embedded = await deps.embedding.embed({
      texts: variants.map((variant) => variant.query),
      ...(deps.model ? { model: deps.model } : {}),
    });
    if (embedded.vectors.length !== variants.length) {
      throw new TouchstoneError('RAG_VERIFY_FAILED', '查询嵌入条数与子查询数不一致');
    }
    const queryVectors = embedded.vectors.map(normalize);

    const lists: Array<{
      source: 'bm25' | 'vector';
      items: Array<{ id: string; score?: number }>;
    }> = [];
    const runs: QueryRun[] = [];
    for (let index = 0; index < variants.length; index += 1) {
      const variant = variants[index]!;
      const channelLimit = variant.primary
        ? Math.max(1, Math.ceil(settings.pool * 1.5))
        : Math.max(1, Math.ceil(settings.pool * 0.75));
      const rerankLimit = variant.primary
        ? Math.max(1, settings.pool * 2)
        : Math.max(1, settings.pool);
      const queryVector = queryVectors[index]!;
      const vectorHits = await deps.vectorIndex.search({
        vector: queryVector,
        topK: channelLimit,
      });
      lists.push({
        source: 'vector',
        items: vectorHits.map((hit) => ({ id: hit.chunkId, score: hit.score })),
      });
      const bm25Hits = deps.keyword.search(variant.query, channelLimit);
      lists.push({
        source: 'bm25',
        items: bm25Hits.map((hit) => ({ id: hit.chunk.id, score: hit.score })),
      });
      runs.push({
        variant,
        queryVector,
        candidateIds: balancedUnion(
          bm25Hits.map((hit) => hit.chunk.id),
          vectorHits.map((hit) => hit.chunkId),
          rerankLimit,
        ).filter((id) => current.byId.has(id)),
      });
    }

    const fused = rrfFuse(lists).filter((hit) => current.byId.has(hit.id));
    const fusedById = new Map(fused.map((hit) => [hit.id, hit]));
    const warnings: string[] = [];
    let ranked: FusedHit[] = fused;
    let reranked = false;

    if (settings.rerank && deps.rerank && fused.length > 0) {
      const rerankScores = new Map<string, number>();
      let degraded: string | null = null;
      for (const run of runs) {
        try {
          const scores = await scoreDocuments(
            run.variant.query,
            run.candidateIds,
            run.candidateIds.map((id) => current.byId.get(id)!.text),
          );
          if (scores === null) {
            degraded = '重排不可用，已回退 RRF 分数';
            break;
          }
          for (const [id, score] of scores) {
            if (score > (rerankScores.get(id) ?? Number.NEGATIVE_INFINITY)) {
              rerankScores.set(id, score);
            }
          }
        } catch (error) {
          degraded = `重排失败，已回退 RRF 分数：${messageOf(error)}`;
          break;
        }
      }
      if (degraded !== null) {
        warnings.push(degraded);
      } else {
        reranked = true;
        if (variants.length > 1 || maxScoreOf(rerankScores) < SUPPLEMENT_TRIGGER_SCORE) {
          await supplementScores(current, runs, rerankScores, warnings);
        }
        const rerankedList = [...rerankScores.entries()]
          .map(([id, score]) => withRerankScore(id, fusedById.get(id), score))
          .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
        const extra = fused.filter((hit) => !rerankScores.has(hit.id));
        ranked = [...rerankedList, ...extra];
      }
    }

    /** 无重排时用 RRF 分数；不得混用 BM25/向量的原始分数量纲，否则排序与阈值都会被污染。 */
    const scoreOf = (hit: FusedHit): number => hit.sourceScores.rerank ?? hit.score;
    let candidates = ranked;
    if (settings.minScore > 0) {
      const kept = candidates.filter((hit) => scoreOf(hit) >= settings.minScore);
      if (candidates.length > 0 && kept.length === 0) {
        return outcomeOf(trimmed, started, 'below-threshold', warnings);
      }
      candidates = kept;
    }
    if (candidates.length === 0) return outcomeOf(trimmed, started, 'no-hit', warnings);

    const items = candidates.map((hit) => ({
      chunk: current.byId.get(hit.id)!,
      score: scoreOf(hit),
      rrScore: hit.score,
      sources: hit.sources,
    }));
    const topK = options?.topK ?? settings.topK;
    const context = reranked
      ? assembleRerankedContext(
          current.chunks,
          items,
          settings.budgetChars,
          topK,
          SUPPLEMENT_WINDOW,
        )
      : assembleContext(items, settings.budgetChars, topK);
    const decision = decideAbstain({
      indexEmpty: false,
      hits: context.hits,
      minScore: settings.minScore,
    });
    const elapsedMs = now() - started;
    return {
      query: trimmed,
      hits: context.hits,
      no_evidence: decision.abstain,
      abstain_reason: decision.reason,
      warnings,
      elapsedMs,
      trace: context.hits.map((hit) => ({
        chunk_id: hit.chunk_id,
        doc: hit.doc,
        score: hit.score ?? 0,
        sources: hit.sources ?? [],
        elapsedMs,
      })),
    };
  }

  return search;
}
