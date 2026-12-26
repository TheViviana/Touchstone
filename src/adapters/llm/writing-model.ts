import type { WritingModelPort } from '@ports';
import type { OmlxAdapter } from './omlx';

/** 把 oMLX 的 `chat` 适配成写作生成端口：system + user，一次性返回完整改写结果。 */
export function createOmlxWritingModel(chat: Pick<OmlxAdapter, 'chat'>): WritingModelPort {
  return {
    async generate(request) {
      const result = await chat.chat({
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.user },
        ],
        ...(request.model !== undefined ? { model: request.model } : {}),
        ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
        ...(request.signal !== undefined ? { signal: request.signal } : {}),
      });
      return {
        content: result.content,
        model: result.model,
        ...(result.reasoning ? { reasoning: result.reasoning } : {}),
      };
    },
  };
}
