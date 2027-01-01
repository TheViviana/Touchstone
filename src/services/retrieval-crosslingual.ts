import {
  mergeCrossLingualVariant,
  needsCrossLingualVariant,
  planQueryVariants,
  translate,
} from '@kernel';
import type { Locale, QueryVariant } from '@kernel';
import type {
  QueryVariantSource,
  RetrievalOutcome,
  RetrievalSettings,
  TranslateChatPort,
} from '@ports';

/** 跨语言中文子查询的目标语言名（与翻译服务 targetLang 同一量纲）。 */
const CROSS_LINGUAL_TARGET = '中文';

/** 跨语言中文子查询的翻译超时（毫秒）：超时即降级为无变体，不阻断原检索路径。 */
export const CROSS_LINGUAL_TRANSLATE_TIMEOUT_MS = 8_000;

/**
 * 把翻译端口包成检索依赖的 `translateQuery`：调 `translate(text, target)`、8 秒超时、
 * 去首尾空白；空译文与超时 / 异常一律返回 null（由检索服务记 warning 并走原路径）。
 */
export function createQueryTranslator(
  chat: Pick<TranslateChatPort, 'translate'>,
  timeoutMs: number = CROSS_LINGUAL_TRANSLATE_TIMEOUT_MS,
): (text: string, target: string) => Promise<string | null> {
  return async (text, target) => {
    try {
      const translated = await chat.translate(text, target, {
        onDelta: () => undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
      return translated.trim() === '' ? null : translated.trim();
    } catch {
      return null;
    }
  };
}

export interface PlanSearchVariantsInput {
  query: string;
  settings: RetrievalSettings;
  locale: Locale;
  translateQuery?: (text: string, target: string) => Promise<string | null>;
  now: () => number;
}

export interface PlannedSearchVariants {
  variants: QueryVariant[];
  /** 与 `variants` 下标一一对应的来源标记。 */
  sources: QueryVariantSource[];
  warnings: string[];
  translateMs?: number;
}

/**
 * 查询计划：既有标点 / 多面拆分不变；开关开启且问句非中文时，把中文译文作为
 * secondary 变体并入（失败 / 超时 / 空译文降级为原计划并记 warning）。
 */
export async function planSearchVariants(
  input: PlanSearchVariantsInput,
): Promise<PlannedSearchVariants> {
  const { query, settings, locale, translateQuery, now } = input;
  const max = Math.max(1, settings.maxSubQueries);
  const planned = planQueryVariants(query, max);
  const warnings: string[] = [];
  let variants = planned;
  let crossLingualIndex = -1;
  let translateMs: number | undefined;
  if (settings.crossLingual === true && translateQuery && needsCrossLingualVariant(query)) {
    const started = now();
    try {
      const translated = await translateQuery(query, CROSS_LINGUAL_TARGET);
      const merged = mergeCrossLingualVariant(planned, translated, max);
      if (merged.length > planned.length) {
        variants = merged;
        crossLingualIndex = merged.length - 1;
      } else if ((translated ?? '').trim() === '') {
        warnings.push(translate(locale, 'service.chat.retrieval.crossLingualEmpty'));
      }
    } catch (error) {
      warnings.push(
        translate(locale, 'service.chat.retrieval.crossLingualFailed', {
          reason: error instanceof Error ? error.message : String(error),
        }),
      );
    }
    translateMs = now() - started;
  }
  const sources = variants.map((variant, index): QueryVariantSource =>
    index === crossLingualIndex ? 'cross-lingual' : variant.primary ? 'primary' : 'sub',
  );
  return {
    variants,
    sources,
    warnings,
    ...(translateMs !== undefined ? { translateMs } : {}),
  };
}

/** 命中来源追踪：按「哪个变体给该块召回的分数最高」归属，只作可观测，不参与排序。 */
export interface VariantTracker {
  note(source: QueryVariantSource, id: string, score: number | undefined): void;
  sourceOf(id: string): QueryVariantSource | undefined;
}

export function createVariantTracker(): VariantTracker {
  const best = new Map<string, { source: QueryVariantSource; strength: number }>();
  return {
    note(source, id, score) {
      if (typeof score !== 'number' || score <= 0) return;
      const previous = best.get(id);
      if (!previous || score > previous.strength) best.set(id, { source, strength: score });
    },
    sourceOf(id) {
      return best.get(id)?.source;
    },
  };
}

export interface TraceHitInput {
  chunk_id: string;
  doc: string;
  score?: number;
  sources?: Array<'bm25' | 'vector' | 'rerank'>;
}

/** 命中 trace：附带每个命中首次归属的查询变体来源（有则标注，无则省略）。 */
export function buildHitTrace(
  hits: readonly TraceHitInput[],
  elapsedMs: number,
  tracker: VariantTracker,
): RetrievalOutcome['trace'] {
  return hits.map((hit) => {
    const variant = tracker.sourceOf(hit.chunk_id);
    return {
      chunk_id: hit.chunk_id,
      doc: hit.doc,
      score: hit.score ?? 0,
      sources: hit.sources ?? [],
      ...(variant ? { variant } : {}),
      elapsedMs,
    };
  });
}
