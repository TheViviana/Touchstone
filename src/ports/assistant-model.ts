/**
 * 对话能力共享类型（ADR 0050）：各消费方在自己的窄端口上追加可选能力，
 * 不新建大而全的万能 LLM 端口；只有类型，不含任何实现。
 */

/** 流式事件：正文与思考过程分离，思考内容只用于当前轮展示，不落盘。 */
export type ChatStreamEvent = { type: 'content' | 'reasoning'; text: string };

/** OpenAI 兼容 `response_format`；服务端不支持时适配器自动降级。 */
export interface ResponseFormat {
  type: 'json_object' | 'text';
}

/** OpenAI 兼容工具声明（4a 受控工具调用使用）。 */
export interface ToolSpec {
  type: 'function';
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
}

/** 模型返回的工具调用（流式增量由适配器拼接后给出完整参数串）。 */
export interface ToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}
