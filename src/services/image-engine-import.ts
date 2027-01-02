import type { Locale } from '@kernel';
import {
  DEFAULT_LOCALE,
  TouchstoneError,
  countMarkdown,
  toTouchstoneError,
  translate,
} from '@kernel';
import type { ImageEngineSelection, ImageParseEngine, ImportInput, ImportResult } from '@ports';

/** auto 档质量护栏：MinerU 正文少于原生 OCR 的 80% 时判为识别缩水，回退原生。 */
const MINERU_MIN_CHAR_RATIO = 0.8;
/** 原生对照正文太短（空白/极少文字）时没有比较意义，不做质量回退。 */
const MIN_REFERENCE_CHARS = 80;
export const IMAGE_ENGINE_TIMEOUT_MS = 60_000;

export interface ParseImageInput {
  pages: readonly ImportInput[];
  selection: ImageEngineSelection;
  timeoutMs?: number;
  locale?: Locale;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function availabilityOf(
  engine: ImageParseEngine,
  locale: Locale,
): Promise<{ available: boolean; reason?: string }> {
  try {
    return await engine.isAvailable();
  } catch (error) {
    return {
      available: false,
      reason: translate(locale, 'service.staging.pdf.probeFailed', { message: messageOf(error) }),
    };
  }
}

async function runEngine(engine: ImageParseEngine, input: ParseImageInput): Promise<ImportResult> {
  return engine.parse({
    pages: input.pages,
    timeoutMs: input.timeoutMs ?? IMAGE_ENGINE_TIMEOUT_MS,
    ...(input.locale ? { locale: input.locale } : {}),
  });
}

function charCountOf(markdown: string): number {
  try {
    return countMarkdown(markdown).chars;
  } catch {
    return markdown.length;
  }
}

function withWarning(result: ImportResult, warning: string): ImportResult {
  return { ...result, warnings: [warning, ...result.warnings] };
}

async function preferReadableCandidate(
  candidate: ImportResult,
  builtin: ImageParseEngine,
  input: ParseImageInput,
): Promise<ImportResult> {
  let reference: ImportResult;
  try {
    reference = await runEngine(builtin, input);
  } catch {
    return candidate;
  }
  const referenceChars = charCountOf(reference.markdown);
  const candidateChars = charCountOf(candidate.markdown);
  if (referenceChars < MIN_REFERENCE_CHARS) return candidate;
  if (candidateChars >= referenceChars * MINERU_MIN_CHAR_RATIO) return candidate;
  const locale = input.locale ?? DEFAULT_LOCALE;
  return withWarning(
    reference,
    translate(locale, 'service.staging.image.mineruTooShort', {
      candidate: candidateChars,
      reference: referenceChars,
      percent: Math.round(MINERU_MIN_CHAR_RATIO * 100),
    }),
  );
}

/**
 * 三档图片引擎选择：`builtin` 永不碰外部引擎；`mineru` 强制，不可用或失败即报错；
 * `auto` 探测通过才用外部引擎，任何回退都写 warning（含原因），不静默换引擎。
 */
export async function parseImageWithEngine(input: ParseImageInput): Promise<ImportResult> {
  const { selection } = input;
  const locale = input.locale ?? DEFAULT_LOCALE;
  if (selection.mode === 'builtin') return runEngine(selection.builtin, input);

  const warnings: string[] = [];
  const mineru = selection.mineru;
  if (mineru) {
    const availability = await availabilityOf(mineru, locale);
    if (availability.available) {
      try {
        const candidate = await runEngine(mineru, input);
        return selection.mode === 'auto'
          ? await preferReadableCandidate(candidate, selection.builtin, input)
          : candidate;
      } catch (error) {
        if (selection.mode === 'mineru') throw toTouchstoneError(error, 'IMPORT_PARSE_FAILED');
        warnings.push(
          translate(locale, 'service.staging.image.mineruParseFailed', {
            message: messageOf(error),
          }),
        );
      }
    } else if (selection.mode === 'mineru') {
      const reason =
        availability.reason ?? translate(locale, 'service.staging.pdf.unavailableDefaultReason');
      throw new TouchstoneError(
        'IMPORT_PARSE_FAILED',
        translate(locale, 'service.staging.image.mineruUnavailableError', { reason }),
      );
    } else {
      const reason =
        availability.reason ?? translate(locale, 'service.staging.pdf.unavailableDefaultReason');
      warnings.push(
        translate(locale, 'service.staging.image.mineruUnavailableFallback', { reason }),
      );
    }
  } else if (selection.mode === 'mineru') {
    throw new TouchstoneError(
      'IMPORT_PARSE_FAILED',
      translate(locale, 'service.staging.image.notConfiguredError'),
    );
  } else {
    warnings.push(translate(locale, 'service.staging.image.notConfiguredFallback'));
  }

  const builtin = await runEngine(selection.builtin, input);
  if (warnings.length === 0) return builtin;
  return withWarning(
    builtin,
    warnings.join(translate(locale, 'service.staging.pdf.warningSeparator')),
  );
}
