import type { ToolCall, ToolSpec } from './assistant-model';

/**
 * 受控工具调用端口（ADR 0055 / 方案 4a）。
 * 4a 只接内置只读工具与草稿提出；`McpPort` 仅为 4b 预留接口形状，当前不装配、不调用。
 */

export interface ToolChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  /** 助手消息里模型发起的工具调用（OpenAI 兼容结构）。 */
  toolCalls?: ToolCall[];
  /** `role: 'tool'` 时对应的调用 id。 */
  toolCallId?: string;
  name?: string;
}

export interface ToolChatRequest {
  messages: ToolChatMessage[];
  tools?: ToolSpec[];
  model?: string;
  signal?: AbortSignal;
}

export interface ToolChatResponse {
  content: string;
  model?: string;
  toolCalls?: ToolCall[];
  reasoning?: string;
}

/** 带工具声明的一轮对话端口；不暴露流式工具增量（4a 工具轮次非流式，最终回答沿用既有流式问答）。 */
export interface ToolChatPort {
  chat(request: ToolChatRequest): Promise<ToolChatResponse>;
}

/**
 * 4b 预留：MCP 工具发现与调用端口。4a 不实现、不在组合根装配，
 * 任何 MCP 工具都不会进入内置工具白名单。
 */
export interface McpPort {
  listTools(): Promise<Array<{ name: string; description?: string }>>;
  callTool(name: string, args: Record<string, unknown>): Promise<unknown>;
}

export interface AgentDraftProposal {
  callId: string;
  title: string;
  markdown: string;
}

export interface AgentDraftResult {
  ok: boolean;
  noteId?: string;
  title?: string;
  error?: string;
}

export type AgentToolStatus = 'running' | 'done' | 'error' | 'awaiting-confirm' | 'confirmed';

/** 一次工具调用在界面上的摘要（工具名 / 参数摘要 / 结果摘要 / 状态）；不落盘。 */
export interface AgentToolEvent {
  id: string;
  name: string;
  argsSummary: string;
  status: AgentToolStatus;
  result?: string;
  error?: string;
  draft?: AgentDraftProposal;
}
