import {
  TouchstoneError,
  abstainMessage,
  applyRerank,
  assembleContext,
  decideAbstain,
  renderPromptVariables,
  rrfFuse,
  splitSubQueries,
  verifyAnswer,
} from '@kernel';
import type { PromptVariableValues } from '@kernel';
import type { FusedHit, ChunkOptions, RagChunk } from '@kernel';
import type {
  CitationAnswer,
  CitationAskOptions,
  CitationDocument,
  CitationHealth,
  CitationHistoryTurn,
  CitationKnowledgeSource,
  CitationSearchHit,
  CitationSearchOptions,
  CitationSource,
  CitationStreamHandlers,
  CitationVerifyRequest,
  Clock,
  EmbeddingPort,
  KeywordIndexPort,
  RagChatMessage,
  RagChatPort,
  RerankPort,
  RetrievalOutcome,
  RetrievalPort,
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

export interface RetrievalService extends RetrievalPort {
  search(query: string, options?: { topK?: number }): Promise<RetrievalOutcome>;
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

/**
 * 内置检索：嵌入查询 → 向量/BM25 双路召回 → RRF 融合 → 可选重排（失败降级并记 warning）
 * → 预算拼装 → abstain 判定。查询路由按问号/分号拆多子查询，各自检索后统一融合。
 */
export function createRetrievalService(deps: RetrievalServiceDeps): RetrievalService {
  const now = deps.now ?? (() => globalThis.performance?.now() ?? Date.now());
  let cache: { fp: string; chunks: RagChunk[]; byId: Map<string, RagChunk> } | null = null;

  async function ensureChunks(fp: string): Promise<RagChunk[] | null> {
    if (cache && cache.fp === fp) return cache.chunks;
    const data = await deps.vectorIndex.load();
    if (!data) return null;
    deps.keyword.build(data.chunks);
    cache = {
      fp,
      chunks: data.chunks,
      byId: new Map(data.chunks.map((chunk) => [chunk.id, chunk])),
    };
    return cache.chunks;
  }

  async function search(query: string, options?: { topK?: number }): Promise<RetrievalOutcome> {
    const started = now();
    const trimmed = query.trim();
    const settings = deps.settings();
    if (deps.engine?.() === 'off') return outcomeOf(trimmed, started, 'engine-off');
    if (trimmed === '') return outcomeOf(trimmed, started, 'no-hit');

    const status = await deps.vectorIndex.status();
    if (status.chunks === 0) return outcomeOf(trimmed, started, 'empty-index');
    const chunks = await ensureChunks(status.loadedFp || status.strategy);
    if (!chunks || chunks.length === 0) return outcomeOf(trimmed, started, 'empty-index');

    const subQueries = splitSubQueries(trimmed, Math.max(1, settings.maxSubQueries));
    const embedded = await deps.embedding.embed({
      texts: subQueries,
      ...(deps.model ? { model: deps.model } : {}),
    });
    if (embedded.vectors.length !== subQueries.length) {
      throw new TouchstoneError('RAG_VERIFY_FAILED', '查询嵌入条数与子查询数不一致');
    }

    const lists: Array<{
      source: 'bm25' | 'vector';
      items: Array<{ id: string; score?: number }>;
    }> = [];
    for (let index = 0; index < subQueries.length; index += 1) {
      const subQuery = subQueries[index]!;
      const vectorHits = await deps.vectorIndex.search({
        vector: normalize(embedded.vectors[index]!),
        topK: Math.max(1, settings.pool),
      });
      lists.push({
        source: 'vector',
        items: vectorHits.map((hit) => ({ id: hit.chunkId, score: hit.score })),
      });
      const bm25Hits = deps.keyword.search(subQuery, Math.max(1, settings.pool));
      lists.push({
        source: 'bm25',
        items: bm25Hits.map((hit) => ({ id: hit.chunk.id, score: hit.score })),
      });
    }

    let fused: FusedHit[] = rrfFuse(lists).filter((hit) => cache?.byId.has(hit.id));
    const warnings: string[] = [];
    if (settings.rerank && deps.rerank && fused.length > 0) {
      const pool = fused.slice(0, Math.max(1, settings.pool));
      try {
        const reranked = await deps.rerank.rerank({
          query: trimmed,
          documents: pool.map((hit) => cache!.byId.get(hit.id)!.text),
          topN: pool.length,
        });
        if (reranked === null) {
          warnings.push('重排不可用，已回退 RRF 分数');
        } else {
          const mapped = reranked
            .map((item) => ({ id: pool[item.index]?.id ?? '', score: item.score }))
            .filter((item) => item.id !== '');
          fused = applyRerank(fused, mapped);
        }
      } catch (error) {
        warnings.push(`重排失败，已回退 RRF 分数：${messageOf(error)}`);
      }
    }

    /** 无重排时用 RRF 分数；不得混用 BM25/向量的原始分数量纲，否则排序与阈值都会被污染。 */
    const scoreOf = (hit: FusedHit): number => hit.sourceScores.rerank ?? hit.score;
    let candidates = fused;
    if (settings.minScore > 0) {
      const kept = candidates.filter((hit) => scoreOf(hit) >= settings.minScore);
      if (candidates.length > 0 && kept.length === 0) {
        return outcomeOf(trimmed, started, 'below-threshold', warnings);
      }
      candidates = kept;
    }
    if (candidates.length === 0) return outcomeOf(trimmed, started, 'no-hit', warnings);

    const context = assembleContext(
      candidates.map((hit) => ({
        chunk: cache!.byId.get(hit.id)!,
        score: scoreOf(hit),
        rrScore: hit.score,
        sources: hit.sources,
      })),
      settings.budgetChars,
      options?.topK ?? settings.topK,
    );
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

  return {
    search,

    async verifyAnswer(request: CitationVerifyRequest) {
      const query = request.query?.trim() || request.answer;
      const outcome = await search(query, {
        ...(typeof request.topK === 'number' ? { topK: request.topK } : {}),
      });
      const result = verifyAnswer({
        answer: request.answer,
        ...(request.query ? { query: request.query } : {}),
        ...(request.mode ? { mode: request.mode } : {}),
        ...(typeof request.minCoverage === 'number' ? { minCoverage: request.minCoverage } : {}),
        hits: outcome.hits.map((hit) => ({
          doc: hit.doc,
          chunk_id: hit.chunk_id,
          text: hit.text,
          ...(typeof hit.score === 'number' ? { score: hit.score } : {}),
        })),
      });
      return result;
    },
  };
}

const DEFAULT_SYSTEM_PROMPT = [
  '你是砚（Touchstone）的知识库助手。',
  '只能依据用户提供的资料回答，不要编造资料之外的事实。',
  '引用资料时在对应句末用 [1]、[2] 这样的编号标注，编号必须对应给定资料编号。',
  '如果资料不足以回答，请明确说明“资料中未提及”，不要猜测。',
].join('\n');

function sourceContext(hits: Array<{ doc: string; text: string; section?: string }>): string {
  return hits
    .map((hit, index) => {
      const section = hit.section ? `｜章节：${hit.section}` : '';
      return `[${index + 1}] 文档：${hit.doc}${section}\n${hit.text}`;
    })
    .join('\n\n');
}

function usedIndices(answer: string, count: number): number[] {
  const found: number[] = [];
  for (const match of answer.matchAll(/\[(\d+)\]/g)) {
    const index = Number(match[1]) - 1;
    if (index >= 0 && index < count && !found.includes(index)) found.push(index);
  }
  return found;
}

function toCitationDocuments(hits: CitationSearchHit[], answer: string): CitationDocument[] {
  const used = usedIndices(answer, hits.length);
  const picked = used.length > 0 ? used.map((index) => hits[index]!) : hits;
  return picked.map((hit) => ({
    doc: hit.doc,
    chunk_id: hit.chunk_id,
    text: hit.text,
    ...(hit.section ? { section: hit.section } : {}),
    ...(typeof hit.rr_score === 'number' ? { rr_score: hit.rr_score } : {}),
  }));
}

function buildMessages(
  question: string,
  hits: CitationSearchHit[],
  history: readonly CitationHistoryTurn[] | undefined,
  systemPrompt?: string,
  extraPrompt?: string,
  memoryContext?: string,
  promptContext?: PromptVariableValues,
): RagChatMessage[] {
  const render = (text: string): string =>
    promptContext ? renderPromptVariables(text, promptContext).text : text;
  const base = (systemPrompt?.trim() || DEFAULT_SYSTEM_PROMPT).trim();
  const blocks = [render(base)];
  if (extraPrompt?.trim()) blocks.push(`本次提示词要求：\n${render(extraPrompt.trim())}`);
  if (memoryContext?.trim()) blocks.push(`长期回忆（供参考）：\n${render(memoryContext.trim())}`);
  const system = blocks.join('\n\n');
  const messages: RagChatMessage[] = [
    { role: 'system', content: `${system}\n\n参考资料：\n${sourceContext(hits)}` },
  ];
  for (const turn of (history ?? []).slice(-6)) {
    if (turn.content.trim() !== '') {
      messages.push({ role: turn.role, content: turn.content.trim().slice(0, 300) });
    }
  }
  messages.push({ role: 'user', content: question });
  return messages;
}

export interface BuiltinCitationSourceDeps {
  retrieval: RetrievalService;
  chat: RagChatPort;
  clock?: Clock;
  systemPrompt?: () => string;
  /** 系统提示词 / 长期提示词变量取值（`{{user_name}}` 等）。 */
  promptContext?: () => PromptVariableValues;
}

/**
 * 内置问答的引用源：先走内置检索；无证据时直接 abstain 不调模型；
 * 有证据时把命中按编号拼进系统提示词，流式/一次性生成并回填引用。
 */
export function createBuiltinCitationSource(deps: BuiltinCitationSourceDeps): CitationSource {
  const clock = deps.clock ?? { now: () => new Date().toISOString() };
  let sequence = 0;
  const nextTrace = (): string => {
    sequence += 1;
    return `builtin-${clock.now()}-${sequence}`;
  };

  async function generate(
    question: string,
    options: {
      history?: readonly CitationHistoryTurn[];
      model?: string;
      signal?: AbortSignal;
      onDelta?: (text: string) => void;
      extraPrompt?: string;
      memoryContext?: string;
    },
  ): Promise<CitationAnswer> {
    const outcome = await deps.retrieval.search(question);
    if (outcome.no_evidence) {
      const refusal = abstainMessage(outcome.abstain_reason);
      options.onDelta?.(refusal);
      return { answer: refusal, citations: [], trace_id: nextTrace() };
    }
    const messages = buildMessages(
      question,
      outcome.hits,
      options.history,
      deps.systemPrompt?.(),
      options.extraPrompt,
      options.memoryContext,
      deps.promptContext?.(),
    );
    const chatOptions = {
      messages,
      ...(options.model ? { model: options.model } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    };
    let answer = '';
    if (options.onDelta) {
      if (options.signal?.aborted) {
        throw new TouchstoneError('STATE_INVALID', '生成已停止', { cause: 'ABORTED' });
      }
      try {
        for await (const delta of deps.chat.stream(chatOptions)) {
          if (delta) {
            answer += delta;
            options.onDelta(delta);
          }
        }
      } catch (error) {
        if (options.signal?.aborted) {
          throw new TouchstoneError('STATE_INVALID', '生成已停止', { cause: 'ABORTED' });
        }
        throw error;
      }
    } else {
      answer = (await deps.chat.chat(chatOptions)).content;
    }
    return {
      answer,
      citations: toCitationDocuments(outcome.hits, answer),
      trace_id: nextTrace(),
    };
  }

  return {
    ask(question, options) {
      return generate(question, {
        ...(options?.history ? { history: options.history } : {}),
        ...(options?.model ? { model: options.model } : {}),
        ...(options?.extraPrompt ? { extraPrompt: options.extraPrompt } : {}),
        ...(options?.memoryContext ? { memoryContext: options.memoryContext } : {}),
      });
    },

    streamAsk(question, handlers: CitationStreamHandlers) {
      return generate(question, {
        ...(handlers.history ? { history: handlers.history } : {}),
        ...(handlers.model ? { model: handlers.model } : {}),
        ...(handlers.signal ? { signal: handlers.signal } : {}),
        ...(handlers.onDelta ? { onDelta: handlers.onDelta } : {}),
        ...(handlers.extraPrompt ? { extraPrompt: handlers.extraPrompt } : {}),
        ...(handlers.memoryContext ? { memoryContext: handlers.memoryContext } : {}),
      });
    },

    async feedback() {
      // 内置链路无远端反馈表：保留接口形状，不伪造持久化。
    },
  };
}

export interface BuiltinRagBundleDeps {
  retrieval: RetrievalService;
  chat: RagChatPort;
  health: () => Promise<CitationHealth>;
  docs: () => Promise<string[]>;
  reload: () => Promise<{ reloaded: boolean; loadedFp: string }>;
  clock?: Clock;
  systemPrompt?: () => string;
  promptContext?: () => PromptVariableValues;
}

export interface BuiltinRagBundle {
  citationSource: CitationSource;
  knowledgeSource: CitationKnowledgeSource;
  rag: {
    health(): Promise<CitationHealth>;
    docs(): Promise<string[]>;
    search(query: string, options?: CitationSearchOptions): Promise<CitationSearchHit[]>;
    verifyAnswer(
      request: CitationVerifyRequest,
    ): Promise<ReturnType<RetrievalService['verifyAnswer']> extends Promise<infer T> ? T : never>;
    ask(question: string, options?: CitationAskOptions): Promise<CitationAnswer>;
    streamAsk(question: string, handlers: CitationStreamHandlers): Promise<CitationAnswer>;
    verify(docId: string): Promise<boolean>;
    reload(): Promise<{ ok: boolean }>;
    feedback(payload: Record<string, unknown>): Promise<void>;
  };
}

/** 一次装配内置问答 + 知识库读取面（compose 只做装配，不重复拼装回调）。 */
export function createBuiltinRagBundle(deps: BuiltinRagBundleDeps): BuiltinRagBundle {
  const citationSource = createBuiltinCitationSource({
    retrieval: deps.retrieval,
    chat: deps.chat,
    ...(deps.clock ? { clock: deps.clock } : {}),
    ...(deps.systemPrompt ? { systemPrompt: deps.systemPrompt } : {}),
    ...(deps.promptContext ? { promptContext: deps.promptContext } : {}),
  });
  const search = (query: string, options?: CitationSearchOptions) =>
    deps.retrieval
      .search(query, { ...(typeof options?.topK === 'number' ? { topK: options.topK } : {}) })
      .then((outcome) => outcome.hits);
  return {
    citationSource,
    knowledgeSource: {
      health: deps.health,
      docs: deps.docs,
      search,
      verifyAnswer: (request) => deps.retrieval.verifyAnswer(request),
    },
    rag: {
      health: deps.health,
      docs: deps.docs,
      search,
      verifyAnswer: (request) => deps.retrieval.verifyAnswer(request),
      ask: (question, options) => citationSource.ask(question, options),
      streamAsk: (question, handlers) => citationSource.streamAsk!(question, handlers),
      verify: async (docId) => (await deps.docs()).includes(docId),
      reload: async () => ({ ok: (await deps.reload()).reloaded }),
      feedback: (payload) => citationSource.feedback(payload),
    },
  };
}

export type { ChunkOptions };
