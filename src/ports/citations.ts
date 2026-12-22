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

/**
 * 问答只需要两个端点：提问与反馈。适配器结构匹配即可注入，
 * 服务层不反向依赖适配器（依赖方向 services → ports）。
 */
export interface CitationSource {
  ask(question: string): Promise<CitationAnswer>;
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
}
