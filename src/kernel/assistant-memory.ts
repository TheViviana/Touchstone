/**
 * 长期回忆的纯规则（ADR 0054）：上限、哈希键、向量排序、关键词排序与上下文截断。
 * 零 IO；真相文本在工作区文件，向量只是可按文本哈希失效的派生缓存。
 */
import { fnv1a64 } from './rag/hash';

/** 单个界面可保留的回忆条数上限。 */
export const MEMORY_LIMIT = 12;
/** 注入上下文的最大字符数。 */
export const MEMORY_CONTEXT_CHARS = 4000;
/** 单条回忆文本的最大字符数。 */
export const MEMORY_TEXT_CHARS = 1000;
/** 向量召回默认取回条数。 */
export const MEMORY_RECALL_K = 6;
/** 回忆文件相对工作区的固定路径（浏览器预览映射到 localStorage 键）。 */
export const MEMORY_FILE_PATH = 'assistant/memories.json';

export interface RankableMemory {
  readonly id: string;
  readonly text: string;
}

/** 文本哈希：文本变化时向量缓存键自动变化，无需显式失效。 */
export function memoryTextHash(text: string): string {
  return fnv1a64(text);
}

export function memoryVectorKey(entryId: string, textHash: string): string {
  return `${entryId}:${textHash}`;
}

function cosine(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) return Number.NEGATIVE_INFINITY;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < a.length; index += 1) {
    const x = a[index] ?? 0;
    const y = b[index] ?? 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return Number.NEGATIVE_INFINITY;
  return dot / Math.sqrt(normA * normB);
}

/**
 * 按与查询向量的余弦相似度排序，取前 k 条；没有有效向量的条目排在末尾并保持原顺序。
 * 返回新数组，不修改输入。
 */
export function rankMemories<T extends RankableMemory>(
  entries: readonly T[],
  queryVector: readonly number[],
  vectors: Readonly<Record<string, readonly number[] | undefined>>,
  k: number,
): T[] {
  if (k <= 0 || entries.length === 0) return [];
  const scored = entries.map((entry, index) => {
    const vector = vectors[memoryVectorKey(entry.id, memoryTextHash(entry.text))];
    const score = vector ? cosine(queryVector, vector) : Number.NEGATIVE_INFINITY;
    return { entry, score, index };
  });
  scored.sort((left, right) => {
    if (left.score === right.score) return left.index - right.index;
    return right.score - left.score;
  });
  return scored.slice(0, k).map((item) => item.entry);
}

/** 查询词：拉丁词（≥2 字符）与中文二元组；用于无向量时的关键词排序。 */
export function memoryQueryTerms(query: string): string[] {
  const terms = new Set<string>();
  const lower = query.toLowerCase();
  for (const word of lower.match(/[a-z0-9]{2,}/g) ?? []) terms.add(word);
  for (const run of lower.match(/[\u4e00-\u9fff]+/g) ?? []) {
    if (run.length === 1) continue;
    for (let index = 0; index < run.length - 1; index += 1) {
      terms.add(run.slice(index, index + 2));
    }
  }
  return [...terms];
}

/** 关键词排序：按命中的查询词数降序，同分保持原顺序（所有条目都保留，交给截断控制长度）。 */
export function rankMemoriesByKeyword<T extends RankableMemory>(
  entries: readonly T[],
  query: string,
): T[] {
  const terms = memoryQueryTerms(query);
  if (terms.length === 0) return [...entries];
  const scored = entries.map((entry, index) => {
    const text = entry.text.toLowerCase();
    const score = terms.reduce((sum, term) => sum + (text.includes(term) ? 1 : 0), 0);
    return { entry, score, index };
  });
  scored.sort((left, right) => {
    if (left.score === right.score) return left.index - right.index;
    return right.score - left.score;
  });
  return scored.map((item) => item.entry);
}

/** 把条目拼成 `- 文本` 列表并截断到预算字符数（与既有上下文格式保持一致）。 */
export function truncateContext(entries: readonly RankableMemory[], maxChars: number): string {
  if (maxChars <= 0) return '';
  return entries
    .map((entry) => `- ${entry.text}`)
    .join('\n')
    .slice(0, maxChars);
}

/** 解析向量缓存 JSON：只保留有限数值数组，损坏时返回空表。 */
export function parseMemoryVectors(raw: string | null): Record<string, number[]> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const vectors: Record<string, number[]> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(value)) continue;
      if (!value.every((item) => typeof item === 'number' && Number.isFinite(item))) continue;
      vectors[key] = value as number[];
    }
    return vectors;
  } catch {
    return {};
  }
}

/** 只保留当前条目仍有效的向量键，避免缓存随删除/改写无限增长。 */
export function pruneMemoryVectors(
  vectors: Readonly<Record<string, readonly number[]>>,
  entries: readonly RankableMemory[],
): Record<string, number[]> {
  const valid = new Set(
    entries.map((entry) => memoryVectorKey(entry.id, memoryTextHash(entry.text))),
  );
  const kept: Record<string, number[]> = {};
  for (const [key, value] of Object.entries(vectors)) {
    if (valid.has(key)) kept[key] = [...value];
  }
  return kept;
}
