import { tokenize } from './tokenize';

export interface VerifyHitInput {
  doc: string;
  chunk_id: string;
  text: string;
  score?: number;
}

export interface VerifyMatched {
  doc: string;
  chunk_id: string;
  title: string;
  rank: number;
  score?: number;
  token_recall: number;
  match: string;
}

export interface VerifySentence {
  idx: number;
  sentence: string;
  traceable: boolean;
  match: string | null;
  token_recall: number | null;
  matched: VerifyMatched | null;
}

export interface VerifyAnswerResult {
  query: string;
  answer_len: number;
  source_mode: string;
  hits_used: number;
  mode: string;
  min_token_recall: number | null;
  sentences: VerifySentence[];
  total_sentences: number;
  traceable_count: number;
  abstain_count: number;
  skipped_boilerplate: number;
  untraceable: string[];
  coverage: number;
  coverage_pct: number;
  all_traceable: boolean;
  any_traceable: boolean;
  verdict: string;
  refuse: boolean;
  refuse_reason: string;
  refuse_suggested_answer: string;
  message: string;
}

const BOILERPLATE = ['资料中未提及', '未检索到相关内容', '无法回答', '不知道', '未提及'];

function normalize(text: string): string {
  return text.replace(/[\s*_`~|\\>#-]/g, '').toLowerCase();
}

export function splitSentences(answer: string): string[] {
  return answer
    .split(/(?<=[。！？!?.\n])/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function isBoilerplate(sentence: string): boolean {
  return BOILERPLATE.some((phrase) => sentence.includes(phrase));
}

function recallOf(sentenceTokens: readonly string[], hitText: string): number {
  if (sentenceTokens.length === 0) return 0;
  const normalizedHit = normalize(hitText);
  const hitTokens = new Set(tokenize(hitText));
  let matched = 0;
  for (const token of sentenceTokens) {
    if (hitTokens.has(token) || normalizedHit.includes(token)) matched += 1;
  }
  return matched / sentenceTokens.length;
}

export interface VerifyAnswerInput {
  answer: string;
  query?: string;
  hits: readonly VerifyHitInput[];
  mode?: 'balanced' | 'strict';
  minCoverage?: number;
}

/**
 * 内置出处校验：逐句按词元召回与归一化子串匹配命中块；
 * 结构对齐旧 `/verify` 响应，不调用模型。
 */
export function verifyAnswer(input: VerifyAnswerInput): VerifyAnswerResult {
  const mode = input.mode ?? 'balanced';
  const minCoverage = input.minCoverage ?? 0.6;
  const threshold = mode === 'strict' ? 0.75 : 0.5;
  const sentences = splitSentences(input.answer);
  const indexed = input.hits.map((hit, rank) => ({
    hit,
    rank,
    normalized: normalize(hit.text),
    tokens: tokenize(hit.text),
  }));

  let traceableCount = 0;
  let skipped = 0;
  const untraceable: string[] = [];
  const results: VerifySentence[] = [];

  sentences.forEach((sentence, idx) => {
    if (isBoilerplate(sentence)) {
      skipped += 1;
      results.push({
        idx,
        sentence,
        traceable: false,
        match: null,
        token_recall: null,
        matched: null,
      });
      return;
    }
    const normalizedSentence = normalize(sentence);
    const sentenceTokens = tokenize(sentence);
    let best: { entry: (typeof indexed)[number]; recall: number } | null = null;
    for (const entry of indexed) {
      if (entry.tokens.length === 0) continue;
      const recall = recallOf(sentenceTokens, entry.hit.text);
      const substring =
        normalizedSentence.length >= 8 && entry.normalized.includes(normalizedSentence);
      const score = substring ? Math.max(recall, 1) : recall;
      if (!best || score > best.recall) best = { entry, recall: score };
    }
    if (best && best.recall >= threshold) {
      traceableCount += 1;
      results.push({
        idx,
        sentence,
        traceable: true,
        match: sentence,
        token_recall: Number(best.recall.toFixed(4)),
        matched: {
          doc: best.entry.hit.doc,
          chunk_id: best.entry.hit.chunk_id,
          title: best.entry.hit.doc,
          rank: best.entry.rank,
          ...(typeof best.entry.hit.score === 'number' ? { score: best.entry.hit.score } : {}),
          token_recall: Number(best.recall.toFixed(4)),
          match: sentence,
        },
      });
    } else {
      untraceable.push(sentence);
      results.push({
        idx,
        sentence,
        traceable: false,
        match: null,
        token_recall: best ? Number(best.recall.toFixed(4)) : 0,
        matched: null,
      });
    }
  });

  const total = sentences.length - skipped;
  const coverage = total === 0 ? 0 : traceableCount / total;
  const coveragePct = Number((coverage * 100).toFixed(1));
  const allTraceable = total > 0 && traceableCount === total;
  const anyTraceable = traceableCount > 0;
  let verdict = 'untraceable';
  if (total === 0) verdict = 'empty';
  else if (allTraceable) verdict = 'all_traceable';
  else if (coverage >= minCoverage) verdict = 'partial';
  const refuse = total > 0 && coverage < minCoverage;
  return {
    query: input.query ?? '',
    answer_len: input.answer.length,
    source_mode: 'builtin',
    hits_used: input.hits.length,
    mode,
    min_token_recall: threshold,
    sentences: results,
    total_sentences: total,
    traceable_count: traceableCount,
    abstain_count: skipped,
    skipped_boilerplate: skipped,
    untraceable,
    coverage: Number(coverage.toFixed(4)),
    coverage_pct: coveragePct,
    all_traceable: allTraceable,
    any_traceable: anyTraceable,
    verdict,
    refuse,
    refuse_reason: refuse
      ? `coverage ${coveragePct}% < ${Number((minCoverage * 100).toFixed(1))}%`
      : '',
    refuse_suggested_answer: '',
    message: total === 0 ? '答案没有可校验的陈述句' : refuse ? '部分句子缺少出处' : '校验通过',
  };
}
