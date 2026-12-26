import type { PanoramaModelNote, PanoramaModelPort } from '@ports';
import type { OmlxAdapter } from './omlx';

const SYSTEM_PROMPT = [
  '你是知识全景分析助手。只输出一个 JSON 对象，不要输出解释或 Markdown。',
  'JSON 结构：{"statements":[{"text":"一句推断","noteIds":["note-id"]}],"relations":[{"fromNoteId":"note-id","toNoteId":"note-id","label":"关系"}]}。',
  '约束：noteIds、fromNoteId、toNoteId 必须来自输入 notes 的 noteId，禁止编造；不确定就返回空数组。',
].join('\n');

/** 把 oMLX 的 chat 适配成全景推断端口：输入已发布笔记摘要，返回模型原始文本（JSON）。 */
export function createOmlxPanoramaModel(chat: Pick<OmlxAdapter, 'chat'>): PanoramaModelPort {
  return {
    async infer(notes: readonly PanoramaModelNote[]) {
      const result = await chat.chat({
        temperature: 0.1,
        // 结构化输出：服务端不支持时适配器自动降级重试一次（ADR 0050）。
        responseFormat: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: JSON.stringify({ notes }) },
        ],
      });
      return result.content;
    },
  };
}
