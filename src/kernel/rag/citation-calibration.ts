/**
 * 引用来源校准（ADR 0079、ADR 0080）：在模型显式标注的引用之外，从本次上下文里补齐
 * 高相关的原始正文来源，避免只引导读/索引或漏引直接支持正文。
 * 纯函数、零 IO；只做候选筛选，不改变检索命中或排序。
 */
import { tokenizeForSearch } from './tokenize';

export const CITATION_CALIBRATION_LIMIT = 4;

const REFERENCE_ONLY_FILE = /^(?:00-[^/]*|index|readme|toc)\.md$/i;
const REFERENCE_ONLY_NAME = /(?:导读|总索引|目录|指南)/;

export interface CitationCandidate {
  doc: string;
  chunk_id: string;
  score?: number;
  rr_score?: number;
  text?: string;
}

export interface CitationCalibrationOptions {
  /** 支撑文本（通常是答案）：同文档候选块中词项重叠更多者优先（ADR 0080）。 */
  supportText?: string;
}

export function isReferenceOnlyDoc(doc: string): boolean {
  const normalized = doc.replace(/\\/g, '/');
  const file = normalized.split('/').pop() ?? '';
  return REFERENCE_ONLY_FILE.test(file) || REFERENCE_ONLY_NAME.test(file);
}

function overlapCount(text: string | undefined, focus: ReadonlySet<string>): number {
  if (!text || focus.size === 0) return 0;
  const tokens = new Set(tokenizeForSearch(text));
  let count = 0;
  for (const token of tokens) {
    if (focus.has(token)) count += 1;
  }
  return count;
}

/**
 * 选出可补充的校准引用：排除已有引用文档与块、导读/索引/概览类文档，
 * 仅保留有正检索分的命中；文档按最高检索分降序，每篇文档至多补 1 块，最多 limit 块。
 * 同文档候选有 supportText 时优先与答案词项重叠更高的块，同分再按检索分与 chunk_id 稳定排序。
 */
export function pickCalibrationHits<T extends CitationCandidate>(
  hits: readonly T[],
  existing: readonly Pick<CitationCandidate, 'doc' | 'chunk_id'>[],
  limit = CITATION_CALIBRATION_LIMIT,
  options: CitationCalibrationOptions = {},
): T[] {
  const citedDocs = new Set(existing.map((item) => item.doc));
  const citedChunks = new Set(existing.map((item) => item.chunk_id));
  const focus = new Set(tokenizeForSearch(options.supportText ?? ''));
  const byDoc = new Map<string, T[]>();
  for (const hit of hits) {
    if (
      citedChunks.has(hit.chunk_id) ||
      citedDocs.has(hit.doc) ||
      isReferenceOnlyDoc(hit.doc) ||
      typeof hit.score !== 'number' ||
      !Number.isFinite(hit.score) ||
      hit.score <= 0
    ) {
      continue;
    }
    const bucket = byDoc.get(hit.doc);
    if (bucket) bucket.push(hit);
    else byDoc.set(hit.doc, [hit]);
  }
  const rankedDocs = [...byDoc.entries()]
    .map(([doc, list]) => ({
      doc,
      maxScore: Math.max(...list.map((hit) => hit.score ?? 0)),
      chunks: list
        .map((hit) => ({ hit, overlap: overlapCount(hit.text, focus) }))
        .sort(
          (a, b) =>
            b.overlap - a.overlap ||
            (b.hit.score ?? 0) - (a.hit.score ?? 0) ||
            a.hit.chunk_id.localeCompare(b.hit.chunk_id),
        ),
    }))
    .sort((a, b) => b.maxScore - a.maxScore || a.doc.localeCompare(b.doc));
  const picked: T[] = [];
  for (const doc of rankedDocs) {
    if (picked.length >= limit) break;
    picked.push(doc.chunks[0]!.hit);
  }
  return picked;
}
