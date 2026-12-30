import {
  CONTEXT_CALL_TIMEOUT_MS,
  CONTEXT_MAX_OUTPUT_TOKENS,
  TouchstoneError,
  normalizeGeneratedContext,
  parseStructured,
} from '@kernel';
import type { ContextGeneratorPort } from '@ports';
import { z } from 'zod';
import type { OmlxAdapter } from './omlx';

const contextsSchema = z.object({ contexts: z.array(z.string()) });

const SYSTEM_PROMPT = [
  '你是文档索引助手。给定文档标题、导语与若干正文块，为每个块写一句简短上下文，',
  '说明该块在整篇文档中的位置与主题，便于脱离文档单独检索。',
  '要求：每块一句中文，不超过 60 字；不要复述原文，不要编造；',
  '必须返回 JSON 对象 {"contexts":["..."]}，条数与给定块数一致。',
].join('');

export interface ContextModelOptions {
  model?: string;
  timeoutMs?: number;
  maxTokens?: number;
}

/**
 * 模型上下文生成（ADR 0051）：每次调用为一小批缺失块生成上下文（分批由索引服务负责）。
 * 返回条数不一致、空上下文或 JSON 非法都抛错，由索引服务降级为确定性上下文。
 * 使用独立的长超时与输出上限，避免长文生成被对话默认 30s 超时截断。
 */
export function createOmlxContextGenerator(
  chat: Pick<OmlxAdapter, 'chat'>,
  options: ContextModelOptions = {},
): ContextGeneratorPort {
  const timeoutMs = options.timeoutMs ?? CONTEXT_CALL_TIMEOUT_MS;
  const maxTokens = options.maxTokens ?? CONTEXT_MAX_OUTPUT_TOKENS;
  return {
    async generate({ title, lead, blocks, signal }) {
      if (blocks.length === 0) return [];
      const result = await chat.chat({
        temperature: 0.1,
        maxTokens,
        timeoutMs,
        ...(options.model ? { model: options.model } : {}),
        responseFormat: { type: 'json_object' },
        ...(signal ? { signal } : {}),
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: JSON.stringify({ title, lead, blocks }) },
        ],
      });
      const parsed = parseStructured(result.content, contextsSchema);
      if (!parsed.ok) {
        throw new TouchstoneError('LLM_UNAVAILABLE', `Context generation failed: ${parsed.error}`);
      }
      const contexts = parsed.value.contexts.map(normalizeGeneratedContext);
      if (contexts.length !== blocks.length) {
        throw new TouchstoneError(
          'LLM_UNAVAILABLE',
          `Context count mismatch: expected ${blocks.length}, got ${contexts.length}`,
        );
      }
      if (contexts.some((context) => context === '')) {
        throw new TouchstoneError(
          'LLM_UNAVAILABLE',
          'Context generation returned an empty context',
        );
      }
      return contexts;
    },
  };
}
