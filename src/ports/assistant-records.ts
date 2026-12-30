/**
 * 助手侧的记录端口（ADR 0048）：只搬运不透明文本，路径与 JSON 校验在 kernel。
 * 概念解释与对话历史都属于用户内容，必须落到工作区文件而不是浏览器存储或纯内存。
 */

/** 主要概念与手写解释：一篇笔记一个 JSON 文件，读不到时返回 null。 */
export interface ConceptRecordStore {
  load(noteId: string): Promise<string | null>;
  save(noteId: string, text: string): Promise<void>;
  remove(noteId: string): Promise<void>;
}

/** 对话会话、消息与分组：整份快照一个 JSON 文件。 */
export interface ChatHistoryStore {
  load(): Promise<string | null>;
  save(text: string): Promise<void>;
}

/** 长期回忆：整份记录一个工作区文件（`assistant/memories.json`），真相在文件、向量仅派生缓存。 */
export interface MemoryRecordStore {
  load(): Promise<string | null>;
  save(text: string): Promise<void>;
}

/** 结论检验记录：整份映射一个工作区文件（`.touchstone/verdicts/records.json`，ADR 0084）。 */
export interface VerdictRecordStore {
  load(): Promise<string | null>;
  save(text: string): Promise<void>;
}
