import type { CoverageEngine } from '@kernel';
import { TouchstoneError, countMarkdown, removedBlocksFrom, toTouchstoneError } from '@kernel';
import type { ImportResult, PdfEngineResult, PdfEngineSelection, PdfParseEngine } from '@ports';

/** auto 档质量护栏：MinerU 正文少于内置的 80% 时判为识别缩水，回退内置。 */
export const MINERU_MIN_CHAR_RATIO = 0.8;
/** 内置对照正文太短（空页/纯扫描件）时没有比较意义，不做质量回退。 */
const MIN_REFERENCE_CHARS = 80;
export const PDF_ENGINE_TIMEOUT_MS = 1_800_000;
const REMOVED_REASON = '页眉页脚不进入正文（引擎块）';

export interface ParsePdfInput {
  path: string;
  sha256: string;
  originalPath: string;
  selection: PdfEngineSelection;
  timeoutMs?: number;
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
  input: { originalPath: string; fallbackWarnings?: readonly string[] },
): ImportResult {
  const parserId = result.engine.id === 'mineru' ? 'mineru' : 'pdf';
  return {
    title: titleFromMarkdown(result.markdown, input.originalPath),
    markdown: result.markdown,
    source: result.source,
    assets: result.assets,
    warnings: [...(input.fallbackWarnings ?? []), ...result.warnings],
    removedBlocks: removedBlocksFrom(result.blocks, REMOVED_REASON),
    unmeasured: result.unmeasured,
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
): Promise<{ available: boolean; reason?: string }> {
  try {
    return await engine.isAvailable();
  } catch (error) {
    return { available: false, reason: `探测外部引擎失败：${messageOf(error)}` };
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
  return importResultFromEngine(parsed, { originalPath: input.originalPath });
}

function charCountOf(markdown: string): number {
  try {
    return countMarkdown(markdown).chars;
  } catch {
    return markdown.length;
  }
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
  const fallback = importResultFromEngine(reference, {
    originalPath: input.originalPath,
    fallbackWarnings: [
      `MinerU 正文明显少于内置解析（${candidateChars} 字 < 内置 ${referenceChars} 字的 ${Math.round(
        MINERU_MIN_CHAR_RATIO * 100,
      )}%），已回退内置解析`,
    ],
  });
  return fallback;
}

/**
 * 三档选择：`builtin` 永不碰外部进程；`mineru` 强制，不可用或失败即报错；
 * `auto` 探测通过才用外部引擎，任何回退都写 warning（含原因），不静默换引擎。
 */
export async function parsePdfWithEngine(input: ParsePdfInput): Promise<ImportResult> {
  const { selection } = input;
  if (selection.mode === 'builtin') return runEngine(selection.builtin, input);

  const warnings: string[] = [];
  const mineru = selection.mineru;
  if (mineru) {
    const availability = await availabilityOf(mineru);
    if (availability.available) {
      try {
        const candidate = await runEngine(mineru, input);
        return selection.mode === 'auto'
          ? await preferReadableCandidate(candidate, selection.builtin, input)
          : candidate;
      } catch (error) {
        if (selection.mode === 'mineru') throw toTouchstoneError(error, 'IMPORT_PARSE_FAILED');
        warnings.push(`MinerU 解析失败，已回退内置解析：${messageOf(error)}`);
      }
    } else if (selection.mode === 'mineru') {
      throw new TouchstoneError(
        'IMPORT_PARSE_FAILED',
        `MinerU 不可用：${availability.reason ?? '未检测到可用版本'}`,
      );
    } else {
      warnings.push(`MinerU 不可用，已回退内置解析：${availability.reason ?? '未检测到可用版本'}`);
    }
  } else if (selection.mode === 'mineru') {
    throw new TouchstoneError(
      'IMPORT_PARSE_FAILED',
      '未配置外部 PDF 引擎（MinerU），强制模式无法解析',
    );
  } else {
    warnings.push('未配置外部 PDF 引擎（MinerU），已回退内置解析');
  }

  const builtin = await selection.builtin.parse({
    path: input.path,
    sha256: input.sha256,
    timeoutMs: input.timeoutMs ?? PDF_ENGINE_TIMEOUT_MS,
  });
  return importResultFromEngine(builtin, {
    originalPath: input.originalPath,
    fallbackWarnings: [warnings.join('；')],
  });
}
