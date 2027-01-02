import type { CoverageEngine, Locale, PdfPreflightResult } from '@kernel';
import {
  DEFAULT_LOCALE,
  TouchstoneError,
  countMarkdown,
  removedBlocksFrom,
  toTouchstoneError,
  translate,
} from '@kernel';
import type { ImportResult, PdfEngineResult, PdfEngineSelection, PdfParseEngine } from '@ports';

/** auto 档质量护栏：MinerU 正文少于内置的 80% 时判为识别缩水，回退内置。 */
const MINERU_MIN_CHAR_RATIO = 0.8;
/** 内置对照正文太短（空页/纯扫描件）时没有比较意义，不做质量回退。 */
const MIN_REFERENCE_CHARS = 80;
export const PDF_ENGINE_TIMEOUT_MS = 1_800_000;

export interface ParsePdfInput {
  path: string;
  sha256: string;
  originalPath: string;
  selection: PdfEngineSelection;
  timeoutMs?: number;
  locale?: Locale;
}

function basename(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 标题取正文第一个 ATX 标题；没有标题时退回文件名，不编造。 */
export function titleFromMarkdown(markdown: string, fallbackPath: string): string {
  for (const line of markdown.split('\n')) {
    const match = /^#{1,6}\s+(.+?)\s*$/.exec(line);
    if (match?.[1]) return match[1];
  }
  const name = basename(fallbackPath);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/** 引擎结果 → 导入结果：页眉页脚进删除块（页号 + 坐标），引擎版本进 parser。 */
export function importResultFromEngine(
  result: PdfEngineResult,
  input: { originalPath: string; fallbackWarnings?: readonly string[]; locale?: Locale },
): ImportResult {
  const locale = input.locale ?? DEFAULT_LOCALE;
  const parserId = result.engine.id === 'mineru' ? 'mineru' : 'pdf';
  return {
    title: titleFromMarkdown(result.markdown, input.originalPath),
    markdown: result.markdown,
    source: result.source,
    assets: result.assets,
    warnings: [...(input.fallbackWarnings ?? []), ...result.warnings],
    removedBlocks: removedBlocksFrom(
      result.blocks,
      translate(locale, 'service.staging.pdf.removedReason'),
    ),
    unmeasured: result.unmeasured,
    ...(result.unresolvedRefs && result.unresolvedRefs.length > 0
      ? { unresolvedRefs: result.unresolvedRefs }
      : {}),
    ...(result.blockTypes ? { blockTypes: result.blockTypes } : {}),
    limitations: result.limitations,
    parser: {
      id: parserId,
      version: result.engine.version,
      ...(result.engine.mode ? { mode: result.engine.mode } : {}),
    },
  };
}

/** 报告里的引擎标识与 parser 的对应关系：`pdf` 解析器即内置引擎。 */
export function engineOf(parser: { id: string; version: string; mode?: string }): CoverageEngine {
  return {
    id: parser.id === 'mineru' ? 'mineru' : 'builtin',
    version: parser.version,
    ...(parser.mode ? { mode: parser.mode } : {}),
  };
}

async function availabilityOf(
  engine: PdfParseEngine,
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

async function parseEngine(engine: PdfParseEngine, input: ParsePdfInput): Promise<PdfEngineResult> {
  return engine.parse({
    path: input.path,
    sha256: input.sha256,
    timeoutMs: input.timeoutMs ?? PDF_ENGINE_TIMEOUT_MS,
  });
}

async function runEngine(engine: PdfParseEngine, input: ParsePdfInput): Promise<ImportResult> {
  const parsed = await parseEngine(engine, input);
  return importResultFromEngine(parsed, {
    originalPath: input.originalPath,
    locale: input.locale,
  });
}

function charCountOf(markdown: string): number {
  try {
    return countMarkdown(markdown).chars;
  } catch {
    return markdown.length;
  }
}

/** 预检原因转成可读文案，供路由 warning 说明为什么整本交给 MinerU。 */
function preflightReasonOf(preflight: PdfPreflightResult, locale: Locale): string {
  switch (preflight.reason) {
    case 'scanned-document':
    case 'empty-document':
      return translate(locale, 'service.staging.pdf.preflight.reasonEmpty');
    case 'mixed-scan':
    case 'text-layer':
      return translate(locale, 'service.staging.pdf.preflight.reasonScanned', {
        pages: preflight.scannedPages,
        total: preflight.pages,
      });
    case 'sparse-text':
      return translate(locale, 'service.staging.pdf.preflight.reasonSparse', {
        chars: Math.round(preflight.charsPerPage),
      });
    case 'complex-layout':
      return translate(locale, 'service.staging.pdf.preflight.reasonComplex', {
        percent: Math.round(preflight.complexRatio * 100),
      });
    case 'unreadable':
      return translate(locale, 'service.staging.pdf.preflight.reasonUnreadable', {
        pages: preflight.unreadablePages,
      });
    case 'encrypted':
      return translate(locale, 'service.staging.pdf.preflight.reasonEncrypted');
  }
}

function withWarnings(result: ImportResult, warnings: readonly string[]): ImportResult {
  return warnings.length === 0
    ? result
    : { ...result, warnings: [...warnings, ...result.warnings] };
}

/**
 * auto 档的正文质量护栏：MinerU 偶尔会因版面/模型误判只吐少量文字，
 * 此时内置解析通常仍完整。两害相权取其轻，正文明显缩水就回退内置并写明原因；
 * 两边字数接近则保留 MinerU（OCR 档能找回文本层漏掉的句子）。
 */
async function preferReadableCandidate(
  candidate: ImportResult,
  builtin: PdfParseEngine,
  input: ParsePdfInput,
  prefixWarnings: readonly string[] = [],
): Promise<ImportResult> {
  let reference: PdfEngineResult;
  try {
    reference = await parseEngine(builtin, input);
  } catch {
    return candidate;
  }
  const referenceChars = charCountOf(reference.markdown);
  const candidateChars = charCountOf(candidate.markdown);
  if (referenceChars < MIN_REFERENCE_CHARS) return candidate;
  if (candidateChars >= referenceChars * MINERU_MIN_CHAR_RATIO) return candidate;
  const locale = input.locale ?? DEFAULT_LOCALE;
  const fallback = importResultFromEngine(reference, {
    originalPath: input.originalPath,
    locale,
    fallbackWarnings: [
      ...prefixWarnings,
      translate(locale, 'service.staging.pdf.mineruTooShort', {
        candidate: candidateChars,
        reference: referenceChars,
        percent: Math.round(MINERU_MIN_CHAR_RATIO * 100),
      }),
    ],
  });
  return fallback;
}

/** 强制档：不可用、未配置或失败都直接报错，不偷偷换引擎。 */
async function parseMineruForced(
  input: ParsePdfInput,
  selection: PdfEngineSelection,
  locale: Locale,
): Promise<ImportResult> {
  const mineru = selection.mineru;
  if (!mineru) {
    throw new TouchstoneError(
      'IMPORT_PARSE_FAILED',
      translate(locale, 'service.staging.pdf.notConfiguredError'),
    );
  }
  const availability = await availabilityOf(mineru, locale);
  if (!availability.available) {
    const reason =
      availability.reason ?? translate(locale, 'service.staging.pdf.unavailableDefaultReason');
    throw new TouchstoneError(
      'IMPORT_PARSE_FAILED',
      translate(locale, 'service.staging.pdf.mineruUnavailableError', { reason }),
    );
  }
  try {
    return await runEngine(mineru, input);
  } catch (error) {
    throw toTouchstoneError(error, 'IMPORT_PARSE_FAILED');
  }
}

/**
 * auto 档（ADR 0104）：先预检，文本层充足走内置，扫描/稀疏/复杂版面整本交给 MinerU；
 * 预检缺失或失败时保持旧策略（探测通过即用 MinerU）；任何回退都写 warning。
 */
async function parseAuto(
  input: ParsePdfInput,
  selection: PdfEngineSelection,
  locale: Locale,
): Promise<ImportResult> {
  const warnings: string[] = [];
  let preflight: PdfPreflightResult | null = null;
  if (selection.builtin.preflight) {
    try {
      preflight = await selection.builtin.preflight({ path: input.path, sha256: input.sha256 });
    } catch (error) {
      warnings.push(
        translate(locale, 'service.staging.pdf.preflight.failed', { message: messageOf(error) }),
      );
    }
  }

  if (preflight) {
    if (preflight.encrypted) {
      throw new TouchstoneError(
        'IMPORT_PARSE_FAILED',
        translate(locale, 'service.staging.pdf.preflight.encrypted'),
      );
    }
    if (preflight.recommended === 'builtin') {
      if (preflight.scannedPages > 0) {
        warnings.push(
          translate(locale, 'service.staging.pdf.preflight.skippedPages', {
            pages: preflight.scannedPages,
          }),
        );
      }
      const builtin = await parseEngine(selection.builtin, input);
      return importResultFromEngine(builtin, {
        originalPath: input.originalPath,
        locale,
        fallbackWarnings: warnings,
      });
    }
    warnings.push(
      translate(locale, 'service.staging.pdf.preflight.routeMineru', {
        reason: preflightReasonOf(preflight, locale),
      }),
    );
  }

  const mineru = selection.mineru;
  if (mineru) {
    const availability = await availabilityOf(mineru, locale);
    if (availability.available) {
      try {
        const candidate = withWarnings(await runEngine(mineru, input), warnings);
        return await preferReadableCandidate(candidate, selection.builtin, input, warnings);
      } catch (error) {
        warnings.push(
          translate(locale, 'service.staging.pdf.mineruParseFailed', { message: messageOf(error) }),
        );
      }
    } else {
      const reason =
        availability.reason ?? translate(locale, 'service.staging.pdf.unavailableDefaultReason');
      warnings.push(translate(locale, 'service.staging.pdf.mineruUnavailableFallback', { reason }));
    }
  } else {
    warnings.push(translate(locale, 'service.staging.pdf.notConfiguredFallback'));
  }

  const builtin = await parseEngine(selection.builtin, input);
  return importResultFromEngine(builtin, {
    originalPath: input.originalPath,
    locale,
    fallbackWarnings: [warnings.join(translate(locale, 'service.staging.pdf.warningSeparator'))],
  });
}

/**
 * 三档选择：`builtin` 永不碰外部进程；`mineru` 强制，不可用或失败即报错；
 * `auto` 预检后整书路由，回退写 warning（含原因），不静默换引擎。
 */
export async function parsePdfWithEngine(input: ParsePdfInput): Promise<ImportResult> {
  const { selection } = input;
  const locale = input.locale ?? DEFAULT_LOCALE;
  if (selection.mode === 'builtin') return runEngine(selection.builtin, input);
  if (selection.mode === 'mineru') return parseMineruForced(input, selection, locale);
  return parseAuto(input, selection, locale);
}
