/** `/ask` 的一条引用：字段与 RAG2 桥一致，缺失一律 `undefined`，不补默认值、不伪造数字。 */
export interface CitationDocument {
  doc: string;
  chunk_id?: string;
  text?: string;
  section?: string;
  rr_score?: number;
}

export interface CitationAnswer {
  answer: string;
  citations: CitationDocument[];
  trace_id?: string;
}

/** 流式回答的增量回调：桥每吐出一段文本就调用一次，界面据此逐字渲染。 */
export interface CitationStreamHandlers {
  onDelta?(text: string): void;
  /** 用户主动停止时中止底层请求；适配器必须真正 abort，不能只停渲染。 */
  signal?: AbortSignal;
}

/**
 * 问答只需要两个端点：提问与反馈。适配器结构匹配即可注入，
 * 服务层不反向依赖适配器（依赖方向 services → ports）。
 * `streamAsk` 可选：桥支持 SSE 时逐块回调；不提供或桥返回 JSON 时退回一次性 `ask`。
 */
export interface CitationSource {
  ask(question: string): Promise<CitationAnswer>;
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
