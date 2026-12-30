import type { Locale } from '@kernel';
import type { AgentToolEvent } from './agent-tools';

/** `/ask` 的一条引用：字段与 RAG2 桥一致，缺失一律 `undefined`，不补默认值、不伪造数字。 */
export interface CitationDocument {
  doc: string;
  chunk_id?: string;
  text?: string;
  section?: string;
  rr_score?: number;
  sources?: Array<'bm25' | 'vector' | 'rerank'>;
}

export interface CitationAnswer {
  answer: string;
  citations: CitationDocument[];
  trace_id?: string;
}

/** 多轮追问传给 RAG2 的最近对话；桥据此做指代消解与查询改写。 */
export interface CitationHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** 流式回答的增量回调：桥每吐出一段文本就调用一次，界面据此逐字渲染。 */
export interface CitationStreamHandlers {
  onDelta?(text: string): void;
  /** 思考过程增量（ADR 0050）：只用于当前轮折叠展示，不进入答案与历史落盘。 */
  onReasoning?(text: string): void;
  /** 用户主动停止时中止底层请求；适配器必须真正 abort，不能只停渲染。 */
  signal?: AbortSignal;
  /** 同一会话的历史消息（仅 user/assistant 文本），用于多轮追问改写。 */
  history?: readonly CitationHistoryTurn[];
  /** 对话模型选择：为空时走 RAG2 桥默认模型，指定时由应用直连当前模型服务。 */
  model?: string;
  /** 本次选择的长期提示词/技能内容，拼进系统提示词。 */
  extraPrompt?: string;
  /** 自动生成与收集的长期回忆，拼进系统提示词供生成参考。 */
  memoryContext?: string;
  /**
   * 本次选中的技能允许通用回答（ADR 0091）：知识库无命中时仍直达模型，
   * 并改用通用对话系统提示词；默认 false 保持「仅依据资料」与无命中拒答口径。
   */
  allowGeneral?: boolean;
  /** 受控工具调用事件（ADR 0055）：只用于当前轮界面卡片，不进入答案与落盘。 */
  onToolEvent?(event: AgentToolEvent): void;
  /** 界面语言：决定系统提示词与固定标签语种，缺省简体。 */
  locale?: Locale;
}

/** 一次性问答的可选参数：多轮历史与桥的多轮改写一致。 */
export interface CitationAskOptions {
  history?: readonly CitationHistoryTurn[];
  /** 对话模型选择：为空时走 RAG2 桥默认模型，指定时由应用直连当前模型服务。 */
  model?: string;
  extraPrompt?: string;
  memoryContext?: string;
  /** 同 CitationStreamHandlers.allowGeneral（ADR 0091）。 */
  allowGeneral?: boolean;
  /** 界面语言：决定系统提示词与固定标签语种，缺省简体。 */
  locale?: Locale;
}

/**
 * 问答只需要两个端点：提问与反馈。适配器结构匹配即可注入，
 * 服务层不反向依赖适配器（依赖方向 services → ports）。
 * `streamAsk` 可选：桥支持 SSE 时逐块回调；不提供或桥返回 JSON 时退回一次性 `ask`。
 */
export interface CitationSource {
  ask(question: string, options?: CitationAskOptions): Promise<CitationAnswer>;
  streamAsk?(question: string, handlers: CitationStreamHandlers): Promise<CitationAnswer>;
  feedback(payload: Record<string, unknown>): Promise<void>;
}

/** 发布标题 → 笔记与发布时记录的正文哈希；`contentHash` 为 null 表示记录缺失。 */
export interface CitationTarget {
  noteId: string;
  contentHash: string | null;
}

/** 引用回跳的定位器：旧标题也要能映射回同一笔记（改名重发后的旧答案）。 */
export interface CitationLocator {
  locate(publishedTitle: string): Promise<CitationTarget | null>;
  /** 可选批量定位：一次问答有 N 条引用时只扫一遍发布日志与笔记列表（F7）。 */
  locateMany?(publishedTitles: string[]): Promise<Array<CitationTarget | null>>;
}

/** 知识库健康状态：字段与 RAG2 `/health` 对齐，缺字段由适配器拒绝。 */
export interface CitationHealth {
  chunks: number;
  drift: boolean;
  chunks_file_fp: string;
  loaded_fp: string;
  strategy: string;
  dim?: number;
  index_version?: string;
  built_at?: string;
  last_error?: string | null;
  load_ms?: number;
}

/** `/search` 的一条命中：不调模型，直接展示原文片段。 */
export interface CitationSearchHit {
  doc: string;
  chunk_id: string;
  text: string;
  score?: number;
  section?: string;
  rr_score?: number;
  sources?: Array<'bm25' | 'vector' | 'rerank'>;
}

export interface CitationSearchOptions {
  topK?: number;
  /** 启用桥的近邻扩展（相邻块补全）。 */
  expand?: boolean;
  /** 启用桥内自动过滤（默认 true；false 只用于对比/排障）。 */
  filters?: boolean;
}

export interface CitationVerifyMatched {
  doc?: string;
  chunk_id?: string;
  title?: string;
  rank?: number;
  score?: number;
  token_recall?: number;
  match?: string;
}

export interface CitationVerifySentence {
  idx: number;
  sentence: string;
  traceable: boolean;
  match: string | null;
  token_recall?: number | null;
  matched: CitationVerifyMatched | null;
}

export interface CitationVerifyRequest {
  answer: string;
  query?: string;
  topK?: number;
  mode?: 'balanced' | 'strict';
  minCoverage?: number;
}

export interface CitationVerifyResult {
  query: string;
  answer_len: number;
  source_mode: string;
  hits_used: number;
  mode: string;
  min_token_recall: number | null;
  sentences: CitationVerifySentence[];
  total_sentences: number;
  traceable_count: number;
  abstain_count: number;
  skipped_boilerplate: number;
  untraceable: string[];
  coverage: number;
  coverage_pct: number;
  all_traceable: boolean;
  any_traceable: boolean;
  verdict: string;
  refuse: boolean;
  refuse_reason: string;
  refuse_suggested_answer: string;
  message: string;
}

/** 知识库端口：依赖 RAG 桥的 health/docs/search/verify 四个只读端点，不写索引。 */
export interface CitationKnowledgeSource {
  health(): Promise<CitationHealth>;
  docs(): Promise<string[]>;
  search(query: string, options?: CitationSearchOptions): Promise<CitationSearchHit[]>;
  verifyAnswer(request: CitationVerifyRequest): Promise<CitationVerifyResult>;
}
