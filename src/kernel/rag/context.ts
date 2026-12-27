import { fastFuse } from './fusion';
import { tokenizeForSearch } from './tokenize';
import type { FastFeature } from './fusion';
import type { AbstainReason, RagChunk, RagHit, RetrievalDecision } from './types';

export interface QueryVariant {
  query: string;
  /** 原查询本身（或标点拆分后的独立问句）；多面拆出的子查询为 false。 */
  primary: boolean;
}

const QUERY_PUNCT_SPLIT = /[?？;；\n]+/;
const MULTI_CONJ = /(以及|和|与|及|跟)/;
const MULTI_CUE =
  /(如何|怎么|怎|哪|什么|多少|为什么|是否|吗|区别|差异|职责|作用|影响|用法|命令|内容|目标|原则|步骤|方法)/;
const MULTI_REST_LEAD =
  /(各自|分别|都|又|也|均|的|如何|怎么|哪|什么|多少|为什么|是否|用|要|有|是|请|吗|区别|职责|影响|命令|内容|用法|作用|目标|原则)/;
const LATIN_PREFIX = /^([A-Za-z][A-Za-z0-9._-]*(?:\s+[A-Za-z0-9._-]+)*)/;
const CONTEXT_CLAUSE = /(里|中|内|方面|领域)$/;
const CONTEXT_CLAUSE_VERB = /^(.*?[里中内])(?:做|进行|包括|包含|涉及|关于|有关|相关)/;
const ENUM_TAIL =
  /(这几个|这些|那几个|那些|这组|以上|分别|各自|现在|目前|是多少|是什么|有哪些|多少|哪些)/;

/** 拼接查询片段：中英/英文相邻补空格，中文相邻直接相连，保持原词不被粘碎。 */
function appendQueryPart(current: string, part: string): string {
  const next = part.trim();
  if (next === '') return current;
  if (current === '') return next;
  const tail = current[current.length - 1]!;
  const head = next[0]!;
  if (/[A-Za-z0-9]/.test(tail) || /[A-Za-z0-9]/.test(head)) {
    return `${current} ${next}`;
  }
  return `${current}${next}`;
}

function cleanRest(rest: string): string {
  return rest
    .trim()
    .replace(/^(?:各自|分别|都|又|也|均)\s*/, '')
    .replace(/(?:有什么区别|有什么不同|区别是什么)$/, '')
    .trim();
}

function splitConjunction(clause: string, prefix: string): string[] {
  for (const match of clause.matchAll(new RegExp(MULTI_CONJ.source, 'g'))) {
    const left = clause.slice(0, match.index).trim();
    const right = clause.slice(match.index + match[0].length).trim();
    if (left.length < 2 || right.length < 2 || left.length > 36) continue;
    const lead = MULTI_REST_LEAD.exec(right);
    if (!lead || lead.index === 0) continue;
    const rightPart = right.slice(0, lead.index).trim();
    const rest = cleanRest(right.slice(lead.index));
    if (rightPart === '' || rightPart.length > 24 || rest === '') continue;
    const latin = LATIN_PREFIX.exec(left)?.[1]?.trim() ?? '';
    const leftRest = latin ? left.slice(latin.length).trim() : '';
    let first = appendQueryPart(prefix, left);
    first = appendQueryPart(first, rest);
    let second = appendQueryPart(prefix, latin && leftRest ? latin : '');
    second = appendQueryPart(second, rightPart);
    second = appendQueryPart(second, rest);
    if (first !== '' && second !== '' && first !== second) return [first, second];
  }
  return [];
}

function splitEnumeration(clause: string, prefix: string): string[] {
  if (!clause.includes('、')) return [];
  const segments = clause
    .split('、')
    .map((segment) => segment.trim())
    .filter((segment) => segment !== '');
  if (segments.length < 2) return [];
  const last = segments[segments.length - 1]!;
  const tail = ENUM_TAIL.exec(last);
  let shared = '';
  if (tail && tail.index > 0) {
    shared = last.slice(tail.index).trim();
    segments[segments.length - 1] = last.slice(0, tail.index).trim();
  }
  const latin = LATIN_PREFIX.exec(segments[0]!)?.[1]?.trim() ?? '';
  const out: string[] = [];
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]!;
    let item = prefix;
    if (index > 0 && latin && !segment.toLowerCase().includes(latin.toLowerCase())) {
      item = appendQueryPart(item, latin);
    }
    item = appendQueryPart(item, segment);
    item = appendQueryPart(item, shared);
    out.push(item);
  }
  return out;
}

function decomposeMultiAspect(query: string): string[] {
  const clauses = query
    .split(/[，,；;]/)
    .map((clause) => clause.trim())
    .filter((clause) => clause !== '');
  let prefix = '';
  const subs: string[] = [];
  for (const clause of clauses) {
    const verbContext = CONTEXT_CLAUSE_VERB.exec(clause)?.[1]?.trim();
    const scope =
      clause.length <= 24 && CONTEXT_CLAUSE.test(clause) && !MULTI_CONJ.test(clause)
        ? clause
        : verbContext && clause.length <= 40
          ? verbContext
          : null;
    if (scope && !clause.includes('、')) {
      prefix = scope;
      continue;
    }
    const got = splitConjunction(clause, prefix);
    const parts = got.length > 0 ? got : splitEnumeration(clause, prefix);
    for (const part of parts) {
      if (!subs.includes(part)) subs.push(part);
    }
  }
  return subs;
}

/**
 * 查询计划：标点拆分保留原问句片段；无标点的多面问法（“A 和 B 分别/各自 P”“A、B …”）
 * 拆成 1 条原查询 + 若干简单子查询，各自召回/重排后按最高分合并。
 */
export function planQueryVariants(query: string, maxSubQueries = 3): QueryVariant[] {
  const trimmed = query.trim();
  if (trimmed === '') return [];
  const max = Math.max(1, maxSubQueries);
  const parts = trimmed
    .split(QUERY_PUNCT_SPLIT)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (parts.length > 1) return parts.slice(0, max).map((part) => ({ query: part, primary: true }));
  const normalized = trimmed.replace(/^[请问\s]+/, '').replace(/[？?。!！\s]+$/, '');
  if (normalized === '') return [{ query: trimmed, primary: true }];
  const hasCue =
    /[、；;]/.test(normalized) ||
    /(以及|分别|各自)/.test(normalized) ||
    (MULTI_CONJ.test(normalized) && MULTI_CUE.test(normalized));
  if (!hasCue) return [{ query: trimmed, primary: true }];
  const subs = decomposeMultiAspect(normalized);
  if (subs.length < 2) return [{ query: trimmed, primary: true }];
  return [
    { query: trimmed, primary: true },
    ...subs.map((sub) => ({ query: sub, primary: false })),
  ].slice(0, max);
}

/** 多子查询：按中英文问号/分号/换行拆分；多面问法拆出原查询 + 关键词子查询。 */
export function splitSubQueries(query: string, maxSubQueries = 3): string[] {
  return planQueryVariants(query, maxSubQueries).map((variant) => variant.query);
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

export interface AuxiliaryHitCandidate {
  score: number;
  sources?: readonly ('bm25' | 'vector' | 'rerank')[];
}

/** 查询词项在字段上的 idf 加权覆盖率（0..1），用于标题/章节元数据打分。 */
export function tokenCoverage(
  queryTokens: readonly string[],
  field: string,
  idf: ReadonlyMap<string, number>,
): number {
  if (queryTokens.length === 0) return 0;
  const fieldTokens = new Set(tokenizeForSearch(field));
  let total = 0;
  let matched = 0;
  for (const token of queryTokens) {
    const weight = idf.get(token) ?? 1;
    total += weight;
    if (fieldTokens.has(token)) matched += weight;
  }
  return total === 0 ? 0 : matched / total;
}

export interface AuxiliaryScoreInput {
  chunks: readonly RagChunk[];
  positions: ReadonlyMap<string, number>;
  vectors: Float32Array;
  dim: number;
  queryVector: readonly number[];
  queryTokens: readonly string[];
  idf: ReadonlyMap<string, number>;
  bm25Scores: ReadonlyMap<string, number>;
  vectorMax: number;
  bm25Max: number;
  docNorm: ReadonlyMap<string, number>;
}

/**
 * 为候选池之外的同文档块补算一套与快排同口径的真实分数（向量余弦 + BM25 +
 * 标题/章节覆盖 + 文档先验；未进入候选排行，RRF 项按 0 计），保证辅助块有真实检索分数支撑。
 */
export function scoreAuxiliaryCandidates(
  input: AuxiliaryScoreInput,
): Map<string, AuxiliaryHitCandidate> {
  const features: FastFeature[] = [];
  for (const chunk of input.chunks) {
    const position = input.positions.get(chunk.id);
    if (position === undefined || input.dim <= 0) continue;
    const offset = position * input.dim;
    let cosine = 0;
    for (let index = 0; index < input.dim; index += 1) {
      cosine += (input.vectors[offset + index] ?? 0) * (input.queryVector[index] ?? 0);
    }
    const vector = input.vectorMax > 0 ? Math.max(0, cosine) / input.vectorMax : 0;
    const bm25 =
      input.bm25Max > 0 ? Math.max(0, input.bm25Scores.get(chunk.id) ?? 0) / input.bm25Max : 0;
    features.push({
      id: chunk.id,
      vector,
      bm25,
      title: tokenCoverage(input.queryTokens, chunk.title, input.idf),
      section: tokenCoverage(input.queryTokens, chunk.section, input.idf),
      docPrior: input.docNorm.get(chunk.docId) ?? 0,
    });
  }
  const scored = new Map<string, AuxiliaryHitCandidate>();
  for (const hit of fastFuse(features)) {
    scored.set(hit.id, { score: hit.score, sources: hit.sources });
  }
  return scored;
}

export interface AuxiliaryContextInput {
  mainHits: readonly RagHit[];
  byId: ReadonlyMap<string, RagChunk>;
  byDoc: ReadonlyMap<string, readonly RagChunk[]>;
  candidates: ReadonlyMap<string, AuxiliaryHitCandidate>;
  minScore: number;
  budgetChars: number;
  usedChars: number;
}

/**
 * 辅助上下文块（ADR 0072）：仅从 topK 主命中已覆盖的文档中，为每篇文档最多补 1 个未入选块，
 * 仅供回答生成与引用映射，不改变 hits 的文档级 topK 语义。
 * 选择顺序：优先与主块 ordinal 相邻的合格块（分数 >= minScore），其次同文档分数最高者；
 * 必须有真实检索分数支撑；按主命中顺序稳定输出，受剩余预算约束，按 chunk_id 去重。
 */
/** 相邻同章节块优先；跨章节相邻不优先，分数明显更低时取最高分块。 */
export function selectAuxiliaryHits(input: AuxiliaryContextInput): RagHit[] {
  const selectedIds = new Set(input.mainHits.map((hit) => hit.chunk_id));
  const handledDocs = new Set<string>();
  const auxiliary: RagHit[] = [];
  let remaining = input.budgetChars - input.usedChars;
  for (const main of input.mainHits) {
    const mainChunk = input.byId.get(main.chunk_id);
    if (!mainChunk) continue;
    if (handledDocs.has(mainChunk.docId)) continue;
    handledDocs.add(mainChunk.docId);
    const eligible = (input.byDoc.get(mainChunk.docId) ?? [])
      .map((chunk) => ({ chunk, candidate: input.candidates.get(chunk.id) }))
      .filter(
        (entry): entry is { chunk: RagChunk; candidate: AuxiliaryHitCandidate } =>
          entry.candidate !== undefined &&
          !selectedIds.has(entry.chunk.id) &&
          entry.candidate.score >= input.minScore,
      )
      .sort(
        (a, b) =>
          b.candidate.score - a.candidate.score ||
          a.chunk.ordinal - b.chunk.ordinal ||
          a.chunk.id.localeCompare(b.chunk.id),
      );
    if (eligible.length === 0) continue;
    // 同章节的相邻块是主块的上下文延续，优先补入；跨章节的相邻块不优先，
    // 否则会挤掉同文档内分数更高、更贴近问题意图的段落。
    const adjacent = eligible.filter(
      (entry) =>
        entry.chunk.section === mainChunk.section &&
        Math.abs(entry.chunk.ordinal - mainChunk.ordinal) === 1,
    );
    const picked = adjacent[0] ?? eligible[0]!;
    if (picked.chunk.text.length > remaining) continue;
    remaining -= picked.chunk.text.length;
    selectedIds.add(picked.chunk.id);
    auxiliary.push({
      doc: picked.chunk.title,
      chunk_id: picked.chunk.id,
      text: picked.chunk.text,
      score: picked.candidate.score,
      section: picked.chunk.section,
      rr_score: picked.candidate.score,
      ...(picked.candidate.sources && picked.candidate.sources.length > 0
        ? { sources: [...picked.candidate.sources] }
        : {}),
    });
  }
  return auxiliary;
}

export interface ExpandContextOptions {
  /** 同文档相邻选中块合并为一条证据，减少重复切块导致的碎片。 */
  mergeAdjacent?: boolean;
  /** 相邻块扩展半径（0 关闭）；仅对得分不低于 expandMinScore 的命中生效。 */
  expandRadius?: number;
  expandMinScore?: number;
  /** 每条命中最多追加的相邻块字符数。 */
  expandMaxExtraChars?: number;
}

interface ContextMember {
  item: ContextInput;
  chunk: RagChunk;
}

function bestItemOf(group: readonly ContextMember[]): ContextInput {
  return group.reduce((top, member) => (member.item.score > top.item.score ? member : top)).item;
}

function contextHitOf(
  members: readonly ContextMember[],
  score: number,
  best: ContextInput,
): RagHit {
  const text = members.map((member) => member.chunk.text).join('\n\n');
  const anchor = members[0]!.chunk;
  return {
    doc: anchor.title,
    chunk_id: anchor.id,
    text,
    score,
    section: anchor.section,
    rr_score: best.rrScore,
    ...(best.sources ? { sources: [...best.sources] } : {}),
  };
}

/**
 * 重排后的上下文拼装：先按分数取 topK，再把同文档相邻块的选中项合并；
 * 对高分命中把相邻块窗口并入证据（章节补充/相邻扩展），最后按预算裁剪。
 */
export function assembleRerankedContext(
  chunks: readonly RagChunk[],
  items: readonly ContextInput[],
  budgetChars: number,
  topK: number,
  options: ExpandContextOptions = {},
): ContextResult {
  const seen = new Set<string>();
  const ordered = [...items]
    .sort((a, b) => b.score - a.score || a.chunk.ordinal - b.chunk.ordinal)
    .filter((item) => {
      if (seen.has(item.chunk.id)) return false;
      seen.add(item.chunk.id);
      return true;
    });
  const selected = ordered.slice(0, Math.max(0, topK));
  const merge = options.mergeAdjacent === true || (options.expandRadius ?? 0) > 0;
  let groups: ContextMember[][];
  if (!merge) {
    groups = selected.map((item) => [{ item, chunk: item.chunk }]);
  } else {
    const byDoc = new Map<string, ContextMember[]>();
    for (const item of selected) {
      const list = byDoc.get(item.chunk.docId) ?? [];
      list.push({ item, chunk: item.chunk });
      byDoc.set(item.chunk.docId, list);
    }
    groups = [];
    for (const list of byDoc.values()) {
      list.sort((a, b) => a.chunk.ordinal - b.chunk.ordinal);
      let current: ContextMember[] = [list[0]!];
      for (let index = 1; index < list.length; index += 1) {
        const next = list[index]!;
        if (next.chunk.ordinal === current[current.length - 1]!.chunk.ordinal + 1) {
          current.push(next);
        } else {
          groups.push(current);
          current = [next];
        }
      }
      groups.push(current);
    }
    groups.sort((a, b) => {
      const aBest = Math.max(...a.map((member) => member.item.score));
      const bBest = Math.max(...b.map((member) => member.item.score));
      return bBest - aBest || a[0]!.chunk.ordinal - b[0]!.chunk.ordinal;
    });
  }

  const radius = Math.max(0, options.expandRadius ?? 0);
  const minScore = options.expandMinScore ?? 0;
  const maxExtra = Math.max(0, options.expandMaxExtraChars ?? 0);
  if (radius > 0 && maxExtra > 0) {
    const byDoc = new Map<string, Map<number, RagChunk>>();
    for (const chunk of chunks) {
      const map = byDoc.get(chunk.docId) ?? new Map<number, RagChunk>();
      map.set(chunk.ordinal, chunk);
      byDoc.set(chunk.docId, map);
    }
    groups = groups.map((group) => {
      const score = Math.max(...group.map((member) => member.item.score));
      if (score < minScore) return group;
      const best = bestItemOf(group);
      const ordinals = new Set(group.map((member) => member.chunk.ordinal));
      const members = [...group];
      let addedChars = 0;
      for (let distance = 1; distance <= radius; distance += 1) {
        const bases = [...ordinals];
        for (const base of bases) {
          for (const target of [base - distance, base + distance]) {
            if (ordinals.has(target)) continue;
            const neighbor = byDoc.get(group[0]!.chunk.docId)?.get(target);
            if (!neighbor) continue;
            if (addedChars + neighbor.text.length > maxExtra) continue;
            addedChars += neighbor.text.length;
            ordinals.add(target);
            members.push({
              item: {
                chunk: neighbor,
                score: best.score,
                rrScore: best.rrScore,
                sources: best.sources,
              },
              chunk: neighbor,
            });
          }
        }
      }
      members.sort((a, b) => a.chunk.ordinal - b.chunk.ordinal);
      return members;
    });
  }

  const hits: RagHit[] = [];
  let usedChars = 0;
  for (const group of groups) {
    const orderedGroup = [...group].sort((a, b) => a.chunk.ordinal - b.chunk.ordinal);
    const best = bestItemOf(orderedGroup);
    const score = Math.max(...orderedGroup.map((member) => member.item.score));
    const hit = contextHitOf(orderedGroup, score, best);
    if (hits.length > 0 && usedChars + hit.text.length > budgetChars) continue;
    usedChars += hit.text.length;
    hits.push(hit);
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
