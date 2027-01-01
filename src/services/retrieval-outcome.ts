import type { FusedHit } from '@kernel';
import type { RetrievalOutcome } from '@ports';

/** 向量归一化：查询嵌入在余弦检索前统一成单位向量。 */
export function normalize(vector: number[]): number[] {
  let norm = 0;
  for (const value of vector) norm += value * value;
  const length = Math.sqrt(norm);
  if (length === 0) return vector.slice();
  return vector.map((value) => value / length);
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 空结果 outcome：早退分支（关闭 / 空问句 / 空索引 / 无命中 / 低于阈值）共用。 */
export function outcomeOf(
  query: string,
  started: number,
  reason: RetrievalOutcome['abstain_reason'],
  warnings: string[] = [],
): RetrievalOutcome {
  return {
    query,
    hits: [],
    no_evidence: true,
    abstain_reason: reason,
    warnings,
    elapsedMs: (globalThis.performance?.now() ?? Date.now()) - started,
    trace: [],
  };
}

/** 重排分覆盖融合分：保留原有来源标记，并追加 `rerank` 来源。 */
export function withRerankScore(id: string, base: FusedHit | undefined, score: number): FusedHit {
  const sources = base?.sources ?? [];
  return {
    id,
    score,
    sources: sources.includes('rerank') ? [...sources] : [...sources, 'rerank'],
    sourceScores: { ...(base?.sourceScores ?? {}), rerank: score },
  };
}

export function maxScoreOf(scores: ReadonlyMap<string, number>): number {
  let best = 0;
  for (const score of scores.values()) {
    if (score > best) best = score;
  }
  return best;
}
