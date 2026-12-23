/**
 * AI 翻译适配器：复用 OpenAI 兼容流式端点（oMLX / Ollama / 云厂商），
 * 单段一次请求，逐块返回译文。提示词由 kernel 统一构造。
 */
import { buildTranslatePrompt, TouchstoneError } from '@kernel';
import type { TranslateChatPort } from '@ports';
import { createOmlxAdapter, type OmlxOptions } from './omlx';

export interface TranslateChatOptions extends OmlxOptions {
  /** 模型名；缺省交给端点默认模型。 */
  model?: string;
}

function isAborted(signal?: AbortSignal): boolean {
  return signal?.aborted === true;
}

export function createTranslateChat(options: TranslateChatOptions): TranslateChatPort {
  const adapter = createOmlxAdapter(options);

  return {
    async translate(text, targetLang, handlers) {
      if (text.trim() === '') throw new TouchstoneError('STATE_INVALID', '没有可翻译的内容');
      if (isAborted(handlers.signal)) {
        throw new TouchstoneError('CANCELLED', '已取消翻译');
      }
      let output = '';
      for await (const delta of adapter.stream({
        model: options.model,
        signal: handlers.signal,
        messages: [{ role: 'user', content: buildTranslatePrompt(text, targetLang) }],
      })) {
        if (isAborted(handlers.signal)) {
          throw new TouchstoneError('CANCELLED', '已取消翻译');
        }
        output += delta;
        handlers.onDelta(delta);
      }
      if (isAborted(handlers.signal)) {
        throw new TouchstoneError('CANCELLED', '已取消翻译');
      }
      const trimmed = output.trim();
      if (trimmed === '') throw new TouchstoneError('LLM_UNAVAILABLE', 'AI 未返回译文');
      return trimmed;
    },
  };
}
