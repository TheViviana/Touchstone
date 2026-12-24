import type { AbstainReason, RagChunk, RagHit, RetrievalDecision } from './types';

/** 多子查询：按中英文问号/分号/换行拆分；只有一个子问题时保持原查询。 */
export function splitSubQueries(query: string, maxSubQueries = 3): string[] {
  const trimmed = query.trim();
  if (trimmed === '') return [];
  const parts = trimmed
    .split(/[?？;；\n]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (parts.length <= 1) return [trimmed];
  return parts.slice(0, Math.max(1, maxSubQueries));
}

export interface ContextInput {
  chunk: RagChunk;
  score: number;
  rrScore: number;
  sources: readonly ('bm25' | 'vector' | 'rerank')[];
}

export interface ContextResult {
  hits: RagHit[];
  usedChars: number;
}

/**
 * 上下文拼装：去重（同 chunk 只留一次）、按来源分组、预算内截断、编号顺序与 hits 下标一致。
 * 预算不足时整块跳过，不截断单块正文（保证引用片段可回跳）。
 */
export function assembleContext(
  items: readonly ContextInput[],
  budgetChars: number,
  topK: number,
): ContextResult {
  const seen = new Set<string>();
  const ordered = [...items]
    .sort((a, b) => b.score - a.score || a.chunk.ordinal - b.chunk.ordinal)
    .filter((item) => {
      if (seen.has(item.chunk.id)) return false;
      seen.add(item.chunk.id);
      return true;
    });

  const hits: RagHit[] = [];
  let usedChars = 0;
  for (const item of ordered) {
    if (hits.length >= topK) break;
    if (hits.length > 0 && usedChars + item.chunk.text.length > budgetChars) continue;
    usedChars += item.chunk.text.length;
    hits.push({
      doc: item.chunk.title,
      chunk_id: item.chunk.id,
      text: item.chunk.text,
      score: item.score,
      section: item.chunk.section,
      rr_score: item.rrScore,
      ...(item.sources ? { sources: [...item.sources] } : {}),
    });
  }
  return { hits, usedChars };
}

export interface AbstainInput {
  indexEmpty: boolean;
  engineOff?: boolean;
  hits: ReadonlyArray<{ score?: number; rr_score?: number }>;
  minScore?: number;
}

/** abstain 判定：显式返回原因，不允许用空数组冒充正常结果。 */
export function decideAbstain(input: AbstainInput): RetrievalDecision {
  if (input.engineOff) return { abstain: true, reason: 'engine-off' };
  if (input.indexEmpty) return { abstain: true, reason: 'empty-index' };
  if (input.hits.length === 0) return { abstain: true, reason: 'no-hit' };
  const minScore = input.minScore ?? 0;
  if (minScore > 0) {
    const best = Math.max(
      ...input.hits.map((hit) =>
        typeof hit.rr_score === 'number'
          ? hit.rr_score
          : typeof hit.score === 'number'
            ? hit.score
            : 0,
      ),
    );
    if (best < minScore) return { abstain: true, reason: 'below-threshold' };
  }
  return { abstain: false, reason: null };
}

export function abstainMessage(reason: AbstainReason | null): string {
  switch (reason) {
    case 'engine-off':
      return '检索引擎已关闭，未检索知识库。';
    case 'empty-index':
      return '知识库索引为空，请先发布并重建索引。';
    case 'no-hit':
      return '资料中未提及（未检索到相关内容）。';
    case 'below-threshold':
      return '检索结果相关度不足，资料中未提及。';
    default:
      return '';
  }
}
