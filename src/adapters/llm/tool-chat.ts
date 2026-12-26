import type { ToolChatPort, ToolChatRequest, ToolChatResponse } from '@ports';
import type { ChatMessage, ChatOptions, ChatResult } from './omlx';

/** oMLX 适配器里与工具对话相关的最小面，避免端口依赖具体适配器实现。 */
export interface OmlxToolChatSource {
  chat(options: ChatOptions): Promise<ChatResult>;
}

function toChatMessages(request: ToolChatRequest): ChatMessage[] {
  return request.messages.map((message) => ({
    role: message.role,
    content: message.content,
    ...(message.toolCalls ? { tool_calls: message.toolCalls } : {}),
    ...(message.toolCallId ? { tool_call_id: message.toolCallId } : {}),
    ...(message.name ? { name: message.name } : {}),
  }));
}

/**
 * 把既有 oMLX 对话适配器适配成 `ToolChatPort`（ADR 0055）。
 * 只做消息字段映射，不在适配器内做白名单或执行逻辑——那属于 kernel/services。
 */
export function createOmlxToolChat(source: OmlxToolChatSource): ToolChatPort {
  return {
    async chat(request: ToolChatRequest): Promise<ToolChatResponse> {
      const result = await source.chat({
        messages: toChatMessages(request),
        ...(request.model ? { model: request.model } : {}),
        ...(request.tools && request.tools.length > 0 ? { tools: request.tools } : {}),
        ...(request.signal ? { signal: request.signal } : {}),
      });
      return {
        content: result.content,
        ...(result.model ? { model: result.model } : {}),
        ...(result.toolCalls && result.toolCalls.length > 0 ? { toolCalls: result.toolCalls } : {}),
        ...(result.reasoning ? { reasoning: result.reasoning } : {}),
      };
    },
  };
}
