import type {
  AbstainReason,
  Locale,
  RagChunk,
  RagIndexStatus,
  RagManifest,
  VectorHit,
} from '@kernel';
import type { ChatStreamEvent, ResponseFormat } from './assistant-model';
import type { CitationSearchHit, CitationVerifyRequest, CitationVerifyResult } from './citations';
import type {
  MaintenanceDoc,
  MaintenanceHealth,
  ProgramOutput,
  RebuildInput,
} from './rag-maintenance';

/** 嵌入端口：OpenAI 兼容 /v1/embeddings；一次调用返回同维度向量。 */
export interface EmbeddingResult {
  vectors: number[][];
  model: string;
  dim: number;
}

export interface EmbeddingPort {
  embed(input: { texts: string[]; model?: string; signal?: AbortSignal }): Promise<EmbeddingResult>;
}

export interface LoadedIndexData {
  manifest: RagManifest;
  chunks: RagChunk[];
  vectors: Float32Array;
}

/**
 * 向量索引端口：向量写入/近邻查询在 Rust 侧；commit 原子替换整目录。
 * `load` 供增量重建读取旧块与旧向量，内存实现与 Tauri 实现同契约。
 */
export interface VectorIndexPort {
  status(): Promise<RagIndexStatus>;
  reload(): Promise<RagIndexStatus>;
  commit(input: {
    manifest: RagManifest;
    chunks: RagChunk[];
    vectors: Float32Array;
  }): Promise<RagIndexStatus>;
  search(input: { vector: number[]; topK: number }): Promise<VectorHit[]>;
  load(): Promise<LoadedIndexData | null>;
}

/** 关键词索引端口：kernel BM25 的内存包装（纯算法，可替换）。 */
export interface KeywordIndexPort {
  build(chunks: readonly RagChunk[]): void;
  search(query: string, limit: number): Array<{ chunk: RagChunk; score: number }>;
}

/** 重排端口：返回 null 表示本次不可用/已降级，由调用方记录 warning 并回退。 */
export interface RerankPort {
  rerank(input: {
    query: string;
    documents: string[];
    topN: number;
    signal?: AbortSignal;
  }): Promise<Array<{ index: number; score: number }> | null>;
}

export interface RetrievalSettings {
  topK: number;
  pool: number;
  minScore: number;
  rerank: boolean;
  /**
   * 排序模式：`fast`（默认）用确定性特征融合，`rrf` 保留旧的纯名次融合。
   * 只影响「不用重排模型」的那条路径；开启 `rerank` 时仍走模型重排。
   */
  rankMode?: 'rrf' | 'fast';
  budgetChars: number;
  maxSubQueries: number;
  /**
   * 跨语言检索（英文实验期，默认关闭）：非中文问句额外并跑一条中文子查询，
   * 作为非主查询变体并入既有融合链路（见 docs/proposals/2027-01-01-en-crosslingual-retrieval.md）。
   */
  crossLingual?: boolean;
}

/** 查询变体来源：原问句主查询 / 既有标点与多面拆分的子查询 / 跨语言中文子查询。 */
export type QueryVariantSource = 'primary' | 'sub' | 'cross-lingual';

export interface RetrievalOutcome {
  query: string;
  /** topK 文档级主命中（配额保证跨文档覆盖，指标只统计这里）。 */
  hits: CitationSearchHit[];
  /**
   * 辅助上下文块：仅来自 hits 已覆盖文档的补充块，只供回答生成与引用映射，
   * 不计入 hits 的 topK 文档命中统计（ADR 0072）。
   */
  auxiliary_hits?: CitationSearchHit[];
  no_evidence: boolean;
  abstain_reason: AbstainReason | null;
  warnings: string[];
  elapsedMs: number;
  /** 可观测：每命中融合来源与原始分。 */
  trace: Array<{
    chunk_id: string;
    doc: string;
    score: number;
    sources: Array<'bm25' | 'vector' | 'rerank'>;
    /** 该命中首次被哪类查询变体召回（可观测，不参与排序）。 */
    variant?: QueryVariantSource;
    elapsedMs: number;
  }>;
  /** 可观测：本次检索实际使用的查询计划及其来源。 */
  variants?: Array<{ query: string; source: QueryVariantSource }>;
  /** 可观测：跨语言中文子查询取译文耗时（毫秒）；未触发时不出现。 */
  translateMs?: number;
}

/** 检索端口：只读查询与出处校验。 */
export interface RetrievalPort {
  search(query: string, options?: { topK?: number; locale?: Locale }): Promise<RetrievalOutcome>;
  verifyAnswer(request: CitationVerifyRequest): Promise<CitationVerifyResult>;
}

/**
 * 索引维护端口（收敛旧 `RagMaintenance`）：发布事务与设置页共用同一面；
 * 内置引擎的 rebuild 不接受外部目录/命令，只用固定工作区索引。
 */
export interface IndexMaintenancePort {
  rebuild(input?: RebuildInput): Promise<ProgramOutput>;
  reload(): Promise<{ reloaded: boolean; loadedFp: string }>;
  health(): Promise<MaintenanceHealth>;
  docs(): Promise<MaintenanceDoc[]>;
  status(): Promise<RagIndexStatus>;
}

export interface RagChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface RagChatOptions {
  messages: RagChatMessage[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  /** OpenAI 兼容结构化输出（ADR 0050）；不支持时由适配器自动降级一次。 */
  responseFormat?: ResponseFormat;
}

/** 生成端口：inner builtin ask 的模型调用（由 oMLX 适配器桥接）。 */
export interface RagChatPort {
  chat(input: RagChatOptions): Promise<{ content: string; reasoning?: string }>;
  /** 兼容包装：只产出正文增量。 */
  stream(input: RagChatOptions): AsyncGenerator<string>;
  /** 可选事件流：正文与思考过程分离；提供时问答用它接收思考事件。 */
  streamEvents?(input: RagChatOptions): AsyncGenerator<ChatStreamEvent>;
}

export interface IndexRebuildReport {
  chunks: number;
  docs: number;
  dim: number;
  rebuiltDocs: number;
  tombstoned: number;
  fullRebuild: boolean;
  elapsedMs: number;
}

export interface IndexMaintenanceService {
  rebuild(input?: { signal?: AbortSignal }): Promise<IndexRebuildReport>;
  status(): Promise<RagIndexStatus>;
  reload(): Promise<RagIndexStatus>;
  docs(): Promise<MaintenanceDoc[]>;
  health(): Promise<MaintenanceHealth>;
}

/** 上下文生成端口（ADR 0051）：按文档一次生成每块 ≤60 字的上下文；失败由索引服务降级。 */
export interface ContextGeneratorPort {
  generate(input: {
    title: string;
    lead: string;
    blocks: readonly string[];
    signal?: AbortSignal;
  }): Promise<string[]>;
}
