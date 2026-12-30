import {
  FAST_FLOOR,
  TouchstoneError,
  assembleContext,
  assembleRerankedContext,
  balancedUnion,
  buildSectionIndex,
  chunkIndexText,
  decideAbstain,
  detectScript,
  fastFuse,
  isCrossScript,
  normalizeByMax,
  planQueryVariants,
  rankSectionChildren,
  rrfFuse,
  searchSectionIndex,
  tokenCoverage,
  tokenizeForSearch,
  DEFAULT_LOCALE,
  translate,
} from '@kernel';
import type { FusedHit, Locale, QueryVariant, RagChunk, RagHit, SectionIndex } from '@kernel';
import { buildAuxiliaryHits } from './retrieval-aux';
import type { AuxiliaryRankState } from './retrieval-aux';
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
  /** 检索降级 warning 等可见提示语言，缺省简体。 */
  locale?: Locale;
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
/** 同一文档最多占的上下文位：防止一份“目录型”文档用 6 个块淹掉跨文档问题的其他答案。 */
const FAST_MAX_PER_DOC = 1;

interface ChunkCache {
  fp: string;
  chunks: RagChunk[];
  byId: Map<string, RagChunk>;
  byDoc: Map<string, RagChunk[]>;
  positions: Map<string, number>;
  vectors: Float32Array;
  dim: number;
  sections?: SectionIndex;
  metaIdf?: Map<string, number>;
}

type RecallSource = 'bm25' | 'vector';

interface RecallList {
  source: RecallSource;
  items: Array<{ id: string; score?: number }>;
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
  const locale = deps.locale ?? DEFAULT_LOCALE;
  let cache: ChunkCache | null = null;

  async function ensureCache(fp: string): Promise<ChunkCache | null> {
    if (cache && cache.fp === fp) return cache;
    const data = await deps.vectorIndex.load();
    if (!data) return null;
    deps.keyword.build(data.chunks);
    const byDoc = new Map<string, RagChunk[]>();
    for (const chunk of data.chunks) {
      const bucket = byDoc.get(chunk.docId);
      if (bucket) bucket.push(chunk);
      else byDoc.set(chunk.docId, [chunk]);
    }
    cache = {
      fp,
      chunks: data.chunks,
      byId: new Map(data.chunks.map((chunk) => [chunk.id, chunk])),
      byDoc,
      positions: new Map(data.chunks.map((chunk, index) => [chunk.id, index])),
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

  /** 标题/章节的 idf 权重：只按元数据统计，语料不变时稳定，用于覆盖率加权。 */
  function metaIdfOf(current: ChunkCache): Map<string, number> {
    if (current.metaIdf) return current.metaIdf;
    const df = new Map<string, number>();
    let docs = 0;
    for (const chunk of current.chunks) {
      const tokens = new Set(tokenizeForSearch(`${chunk.title}\n${chunk.section}`));
      if (tokens.size === 0) continue;
      docs += 1;
      for (const token of tokens) df.set(token, (df.get(token) ?? 0) + 1);
    }
    current.metaIdf = new Map(
      [...df].map(([token, count]) => [token, Math.log(1 + docs / (1 + count))]),
    );
    return current.metaIdf;
  }

  /**
   * 快排：把向量相似、BM25、标题/章节覆盖、同文档先验融合成 0..1 的分数。
   * 不调模型，不改排序以外的链路；同分按 id 稳定排序，便于回归逐题对比。
   */
  function fastRank(
    current: ChunkCache,
    lists: readonly RecallList[],
    queryTokens: readonly string[],
    fused: readonly FusedHit[],
    queryText: string,
  ): { ranked: FusedHit[]; state: AuxiliaryRankState } | null {
    const vectorRaw = new Map<string, number>();
    const bm25Raw = new Map<string, number>();
    for (const list of lists) {
      const target = list.source === 'vector' ? vectorRaw : bm25Raw;
      for (const item of list.items) {
        if (typeof item.score !== 'number' || !current.byId.has(item.id)) continue;
        const previous = target.get(item.id);
        if (previous === undefined || item.score > previous) target.set(item.id, item.score);
      }
    }
    const vectorNorm = normalizeByMax(vectorRaw);
    const bm25Norm = normalizeByMax(bm25Raw);
    // 只用真正有信号的候选：0 相似度 / 0 BM25 的块不能靠 RRF 名次混进上下文。
    const ids = [...new Set([...vectorRaw.keys(), ...bm25Raw.keys()])].filter(
      (id) => (vectorRaw.get(id) ?? 0) > 0 || (bm25Raw.get(id) ?? 0) > 0,
    );
    if (ids.length === 0) return null;
    let vectorMax = 0;
    for (const value of vectorRaw.values()) if (value > vectorMax) vectorMax = value;
    let bm25Max = 0;
    for (const value of bm25Raw.values()) if (value > bm25Max) bm25Max = value;

    // 文档先验：同文档候选块里取最强的一块，再按全库最大值归一化。
    // 不用求和（求和会奖励块多的“目录型”文档，反而把正文挤下去）。
    const combined = new Map<string, number>();
    for (const id of ids) {
      combined.set(id, 0.5 * (vectorNorm.get(id) ?? 0) + 0.5 * (bm25Norm.get(id) ?? 0));
    }
    const perDoc = new Map<string, number[]>();
    for (const id of ids) {
      const docId = current.byId.get(id)!.docId;
      const bucket = perDoc.get(docId);
      if (bucket) bucket.push(combined.get(id) ?? 0);
      else perDoc.set(docId, [combined.get(id) ?? 0]);
    }
    const docScores = new Map<string, number>();
    for (const [docId, values] of perDoc) {
      docScores.set(
        docId,
        values.reduce((best, value) => (value > best ? value : best), 0),
      );
    }
    const docNorm = normalizeByMax(docScores);
    const idf = metaIdfOf(current);

    const rrfRaw = new Map(fused.map((hit) => [hit.id, hit.score]));
    const rrfNorm = normalizeByMax(rrfRaw);
    const queryScript = detectScript(queryText);
    return {
      ranked: fastFuse(
        ids.map((id) => {
          const chunk = current.byId.get(id)!;
          const chunkScript = detectScript(`${chunk.title}\n${chunk.section}\n${chunk.text}`);
          return {
            id,
            rrf: rrfNorm.get(id) ?? 0,
            vector: vectorNorm.get(id) ?? 0,
            bm25: bm25Norm.get(id) ?? 0,
            title: tokenCoverage(queryTokens, chunk.title, idf),
            section: tokenCoverage(queryTokens, chunk.section, idf),
            docPrior: docNorm.get(chunk.docId) ?? 0,
            crossScript: isCrossScript(queryScript, chunkScript),
          };
        }),
      ),
      state: { queryTokens, idf, vectorMax, bm25Max, docNorm },
    };
  }

  /**
   * 同文档配额：按分数取前 topK 个块时，每个文档最多占 perDoc 个位；
   * 位子没填满再从剩下的块里补，避免上下文因此变短。
   */
  function quotaTop<T extends { chunk: RagChunk; score: number }>(
    items: readonly T[],
    topK: number,
    perDoc: number,
  ): T[] {
    const sorted = [...items].sort(
      (a, b) => b.score - a.score || a.chunk.ordinal - b.chunk.ordinal,
    );
    const counts = new Map<string, number>();
    const picked: T[] = [];
    const pickedIds = new Set<string>();
    for (const item of sorted) {
      if (picked.length >= topK) break;
      const used = counts.get(item.chunk.docId) ?? 0;
      if (used >= perDoc) continue;
      counts.set(item.chunk.docId, used + 1);
      picked.push(item);
      pickedIds.add(item.chunk.id);
    }
    for (const item of sorted) {
      if (picked.length >= topK) break;
      if (pickedIds.has(item.chunk.id)) continue;
      picked.push(item);
    }
    return picked;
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
        warnings.push(
          translate(locale, 'service.chat.retrieval.sectionRerankFailed', {
            reason: messageOf(error),
          }),
        );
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
      throw new TouchstoneError(
        'RAG_VERIFY_FAILED',
        'Query embedding count does not match the number of sub-queries',
      );
    }
    const queryVectors = embedded.vectors.map(normalize);

    const lists: RecallList[] = [];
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
    let fastState: AuxiliaryRankState | null = null;
    let reranked = false;
    const modelRerank = settings.rerank && deps.rerank !== undefined;
    const fastMode = !modelRerank && (settings.rankMode ?? 'fast') === 'fast';

    if (fastMode && fused.length > 0) {
      const queryTokens = [
        ...new Set(variants.flatMap((variant) => tokenizeForSearch(variant.query))),
      ];
      const fast = fastRank(current, lists, queryTokens, fused, trimmed);
      if (!fast) return outcomeOf(trimmed, started, 'no-hit', warnings);
      ranked = fast.ranked;
      fastState = fast.state;
    }

    if (modelRerank && fused.length > 0) {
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
            degraded = translate(locale, 'service.chat.retrieval.rerankUnavailable');
            break;
          }
          for (const [id, score] of scores) {
            if (score > (rerankScores.get(id) ?? Number.NEGATIVE_INFINITY)) {
              rerankScores.set(id, score);
            }
          }
        } catch (error) {
          degraded = translate(locale, 'service.chat.retrieval.rerankFailed', {
            reason: messageOf(error),
          });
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
        // 未进重排池的命中没有模型分，直接不拼进上下文：宁可少给一块，也不塞无分噪声。
        ranked = rerankedList;
      }
    }

    /** 无重排时用融合分数；不得混用 BM25/向量的原始分数量纲，否则排序与阈值都会被污染。 */
    const scoreOf = (hit: FusedHit): number => hit.sourceScores.rerank ?? hit.score;
    /** 快排给 0..1 的融合分，配一个地板；旧的 RRF 分数量纲不同，不套用该地板。 */
    const minScore = fastMode ? Math.max(settings.minScore, FAST_FLOOR) : settings.minScore;
    let candidates = ranked;
    if (minScore > 0) {
      const kept = candidates.filter((hit) => scoreOf(hit) >= minScore);
      if (candidates.length > 0 && kept.length === 0) {
        return outcomeOf(trimmed, started, 'below-threshold', warnings);
      }
      candidates = kept;
    }
    if (candidates.length === 0) return outcomeOf(trimmed, started, 'no-hit', warnings);

    const topK = options?.topK ?? settings.topK;
    const scoredItems = candidates.map((hit) => ({
      chunk: current.byId.get(hit.id)!,
      score: scoreOf(hit),
      rrScore: hit.score,
      sources: hit.sources,
    }));
    const items = fastMode ? quotaTop(scoredItems, topK, FAST_MAX_PER_DOC) : scoredItems;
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
      minScore,
    });
    // 快排路径的辅助上下文：只从主命中文档补第二块，供回答/引用，不影响 hits 的文档级统计。
    let auxiliaryHits: RagHit[] = [];
    const primaryRun = runs.find((run) => run.variant.primary) ?? runs[0];
    if (fastMode && fastState && primaryRun && context.hits.length > 0) {
      auxiliaryHits = buildAuxiliaryHits({
        chunks: current.chunks,
        byId: current.byId,
        byDoc: current.byDoc,
        positions: current.positions,
        vectors: current.vectors,
        dim: current.dim,
        ranked,
        state: fastState,
        primaryQuery: primaryRun.variant.query,
        primaryVector: primaryRun.queryVector,
        keyword: deps.keyword,
        minScore,
        budgetChars: settings.budgetChars,
        mainHits: context.hits,
        variantCount: variants.length,
      });
    }
    const elapsedMs = now() - started;
    return {
      query: trimmed,
      hits: context.hits,
      ...(auxiliaryHits.length > 0 ? { auxiliary_hits: auxiliaryHits } : {}),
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
