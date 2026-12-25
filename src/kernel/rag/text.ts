import type { RagChunk } from './types';

/**
 * 块进入嵌入（与章节补充重排）的文本口径：标题 + 章节路径 + 正文。
 * 块正文 `text` 保持不变，引用回跳仍使用原偏移；这里只影响向量/重排的上下文。
 */
export function chunkIndexText(chunk: Pick<RagChunk, 'title' | 'section' | 'text'>): string {
  return `${chunk.title}\n${chunk.section}\n${chunk.text}`;
}
