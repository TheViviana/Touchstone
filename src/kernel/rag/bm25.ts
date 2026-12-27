import { tokenizeForSearch } from './tokenize';
import { chunkIndexText } from './text';
import type { RagChunk } from './types';

export interface Bm25Index {
  readonly chunks: readonly RagChunk[];
  readonly docLengths: readonly number[];
  readonly docTerms: readonly Map<string, number>[];
  readonly df: ReadonlyMap<string, number>;
  readonly avgLength: number;
}

export const BM25_K1 = 1.5;
export const BM25_B = 0.75;

export interface Bm25IndexOptions {
  /**
   * 为 true 时把标题与章节路径并入索引文本（`title\nsection\ntext`）。
   * 内置检索用它补「正文没写标题词」的召回；章节索引仍只用正文，避免重复计分。
   */
  includeMeta?: boolean;
}

/** 从块集合构建 BM25 倒排统计；纯函数，重建幂等。 */
export function createBm25Index(
  chunks: readonly RagChunk[],
  options: Bm25IndexOptions = {},
): Bm25Index {
  const includeMeta = options.includeMeta === true;
  const df = new Map<string, number>();
  const docTerms: Array<Map<string, number>> = [];
  const docLengths: number[] = [];
  let total = 0;
  for (const chunk of chunks) {
    const tokens = tokenizeForSearch(includeMeta ? chunkIndexText(chunk) : chunk.text);
    const counts = new Map<string, number>();
    for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
    docTerms.push(counts);
    docLengths.push(tokens.length);
    total += tokens.length;
    for (const term of counts.keys()) df.set(term, (df.get(term) ?? 0) + 1);
  }
  return {
    chunks,
    docLengths,
    docTerms,
    df,
    avgLength: chunks.length === 0 ? 0 : total / chunks.length,
  };
}

export interface Bm25Hit {
  chunk: RagChunk;
  score: number;
}

function idf(df: number, total: number): number {
  return Math.log(1 + (total - df + 0.5) / (df + 0.5));
}

/**
 * BM25 打分：返回按分数降序、同分按块序号升序的命中。
 * 空查询或空索引返回空数组；不返回 0 分块。
 */
export function searchBm25(index: Bm25Index, query: string, limit = 8): Bm25Hit[] {
  const queryTokens = tokenizeForSearch(query);
  if (queryTokens.length === 0 || index.chunks.length === 0) return [];
  const scored: Array<{ position: number; score: number }> = [];
  for (let position = 0; position < index.chunks.length; position += 1) {
    const length = index.docLengths[position] ?? 0;
    const counts = index.docTerms[position]!;
    let score = 0;
    for (const token of queryTokens) {
      const termCount = counts.get(token);
      if (!termCount) continue;
      const docFreq = index.df.get(token) ?? 0;
      const normalizer =
        termCount + BM25_K1 * (1 - BM25_B + (BM25_B * length) / (index.avgLength || 1));
      score += idf(docFreq, index.chunks.length) * ((termCount * (BM25_K1 + 1)) / normalizer);
    }
    if (score > 0) scored.push({ position, score });
  }
  scored.sort((a, b) => b.score - a.score || a.position - b.position);
  return scored.slice(0, Math.max(0, limit)).map((item) => ({
    chunk: index.chunks[item.position]!,
    score: item.score,
  }));
}
