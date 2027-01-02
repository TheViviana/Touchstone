import type { CoverageLimitation, UnmeasuredMetric } from '@kernel';
import { TouchstoneError, auditBlocks } from '@kernel';
import type { ImportAsset, PdfEngineResult, PdfParseEngine } from '@ports';
import type { MineruProbeResult, MineruRunner } from './probe';
import { probeMineru } from './probe';
import { blocksFromMiddleJson, hasUnstructuredTable, imageBlockCount } from './middle-json';
import { normalizeMineruImageRefs } from '../markdown-images';

/** 子进程、解压与临时目录都由调用方注入：适配器本身不直接碰系统调用。 */
export interface MineruIo {
  ensureDir(path: string): Promise<void>;
  removeDir(path: string): Promise<void>;
  /** 递归列出目录下的文件路径；只用于找引擎产物。 */
  listFiles(dir: string): Promise<string[]>;
  readText(path: string): Promise<string>;
  readBytes(path: string): Promise<Uint8Array>;
  /** 解开 `--format zip` 产物；实现方必须固定 argv、不经 shell。 */
  extractArchive(archive: string, dest: string): Promise<void>;
  /** 可选的文件大小探测：远程 API 有 200MB 单文件上限，提前拒绝不浪费上传。 */
  statSize?(path: string): Promise<number>;
}

export type MineruTier = 'flash' | 'basic' | 'standard' | 'advanced';
export type MineruOcrMode = 'auto' | 'txt' | 'ocr';

export const MINERU_TIERS: readonly MineruTier[] = ['flash', 'basic', 'standard', 'advanced'];
export const MINERU_OCR_MODES: readonly MineruOcrMode[] = ['auto', 'txt', 'ocr'];
export const DEFAULT_MINERU_TIER: MineruTier = 'standard';
/** OCR 优先：实测 digital PDF 的 txt 自动路径会漏掉整句，强制 OCR 能找回。 */
export const DEFAULT_MINERU_OCR_MODE: MineruOcrMode = 'ocr';

export interface MineruParseOptions {
  tier?: MineruTier;
  ocrMode?: MineruOcrMode;
  /** 走 mineru-kit --remote 官方 API（需 Rust 侧注入 MINERU_API_KEY）。 */
  remote?: boolean;
}

/** 官方精准解析 API 单文件上限 200MB；超出需走本地解析或拆分文档。 */
export const MINERU_REMOTE_MAX_BYTES = 200 * 1024 * 1024;

export interface MineruEngineDeps {
  run: MineruRunner;
  io: MineruIo;
  env?: Record<string, string | undefined>;
  /** 设置页记录的绝对路径；缺省走 `TOUCHSTONE_MINERU_BIN`/PATH。 */
  configuredBin?: string;
  /** 注入探针便于单测；缺省调用 `probeMineru`。 */
  probe?: () => Promise<MineruProbeResult>;
  /** 解析档位：flash/basic/standard/advanced；缺省 standard。 */
  tier?: MineruTier;
  /** OCR 模式：auto/txt/ocr；缺省 ocr（质量优先）。 */
  ocrMode?: MineruOcrMode;
  /** 官方 API 模式（mineru-kit --remote）；缺省本地解析。 */
  remote?: boolean;
  /** 覆盖写入引擎 mode 字段；不传时记录 `${tier}/${ocrMode}`（远程追加 `/remote`）。 */
  mode?: string;
  timeoutMs?: number;
  now?: () => number;
  /** 探针没给出引擎版本时的兜底记录值。 */
  version?: string;
}

/** 强制 OCR 会显著慢于文本层（6 页实测约 34s），超时给到 30 分钟。 */
export const MINERU_TIMEOUT_MS = 1_800_000;
/** 超过该页数时强制 OCR 基本必然撞上 30 分钟超时，启动子进程前直接拒绝并给可操作提示。 */
export const MINERU_OCR_MAX_PAGES = 300;
const MINERU_OCR_GUARD_MIN_BYTES = 1024 * 1024;
const MINERU_FALLBACK_VERSION = '2.0.0';
const MINERU_ORIGINALS_PREFIX = 'inbox/originals/';
const MINERU_TMP_ROOT = '.touchstone/tmp/mineru';
const MINERU_TELEMETRY_ENV = 'MINERU_TELEMETRY_DISABLED';

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp)$/i;
const ARCHIVE_EXT = /\.zip$/i;
const MIDDLE_JSON = /middle_?json\.json$/i;
const MEDIA_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
};

/** 粗略统计 PDF 页对象（`/Type /Page`，排除 `/Pages`）；压缩对象流读不到时返回 null。 */
export function countPdfPages(bytes: Uint8Array): number | null {
  const marker = '/Type';
  const page = '/Page';
  let count = 0;
  let index = 0;
  const matches = (start: number, text: string): boolean => {
    if (start + text.length > bytes.length) return false;
    for (let offset = 0; offset < text.length; offset += 1) {
      if (bytes[start + offset] !== text.charCodeAt(offset)) return false;
    }
    return true;
  };
  while (index <= bytes.length - marker.length) {
    if (!matches(index, marker)) {
      index += 1;
      continue;
    }
    let cursor = index + marker.length;
    while (
      cursor < bytes.length &&
      (bytes[cursor] === 0x20 ||
        bytes[cursor] === 0x09 ||
        bytes[cursor] === 0x0a ||
        bytes[cursor] === 0x0d)
    ) {
      cursor += 1;
    }
    if (matches(cursor, page) && bytes[cursor + page.length] !== 's'.charCodeAt(0)) count += 1;
    index += marker.length;
  }
  return count > 0 ? count : null;
}

function basename(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

/**
 * 固定 argv：`mineru-kit parse <原件> --output <临时目录> --format zip --tier <档位> --ocr-mode <模式>`，
 * 官方 API 模式追加 `--remote`；API Key 由 Rust 侧注入环境变量，绝不出现在 argv。
 * 用 zip 是因为 markdown 与 middle_json 两种格式各自只产一半产物，跑两次等于解析两遍。
 * 显式传档位与 OCR 模式，避免 CLI 默认值随版本漂移导致识别质量不可复现。
 */
export function mineruParseArgs(
  input: string,
  outDir: string,
  options: MineruParseOptions = {},
): string[] {
  const tier = options.tier ?? DEFAULT_MINERU_TIER;
  const ocrMode = options.ocrMode ?? DEFAULT_MINERU_OCR_MODE;
  return [
    'parse',
    input,
    '--output',
    outDir,
    '--format',
    'zip',
    '--tier',
    tier,
    '--ocr-mode',
    ocrMode,
    ...(options.remote ? ['--remote'] : []),
  ];
}

/** 只允许读 `inbox/originals/` 下的原件：绝对路径、`..` 与反斜杠一律拒绝。 */
export function assertOriginalsPath(path: string): void {
  const escaped = path.startsWith('/') || path.includes('..') || path.includes('\\');
  if (escaped || !path.startsWith(MINERU_ORIGINALS_PREFIX)) {
    throw new TouchstoneError(
      'FILE_ESCAPE',
      `External engine may only read original files: ${path}`,
    );
  }
}

function mediaTypeOf(name: string): string | undefined {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return MEDIA_TYPES[ext];
}

function dedupe(items: readonly UnmeasuredMetric[]): UnmeasuredMetric[] {
  const seen = new Set<string>();
  const result: UnmeasuredMetric[] = [];
  for (const item of items) {
    const key = `${item.metric}:${item.reason}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

/**
 * MinerU 引擎适配：固定 argv、不经 shell、只读原件、只写临时目录，解析完立刻清理。
 * 结果不采信引擎自报：源计数由 Middle JSON 的块统计得出，Markdown 再按我们的口径核对。
 */
export function createMineruPdfEngine(deps: MineruEngineDeps): PdfParseEngine {
  function currentOptions(): { tier: MineruTier; ocrMode: MineruOcrMode; remote: boolean } {
    return {
      tier: deps.tier ?? DEFAULT_MINERU_TIER,
      ocrMode: deps.ocrMode ?? DEFAULT_MINERU_OCR_MODE,
      remote: deps.remote === true,
    };
  }
  let probed: MineruProbeResult | null = null;

  async function availability(): Promise<MineruProbeResult> {
    if (probed) return probed;
    const result = deps.probe
      ? await deps.probe()
      : await probeMineru({ configuredBin: deps.configuredBin, env: deps.env, run: deps.run });
    probed = result;
    return result;
  }

  async function readOutputs(dir: string): Promise<{
    markdown: string;
    blocks: PdfEngineResult['blocks'];
    assets: ImportAsset[];
    warnings: string[];
    unresolvedRefs: string[];
  }> {
    const outer = await deps.io.listFiles(dir);
    const archive = outer.find((file) => ARCHIVE_EXT.test(file));
    if (!archive) {
      throw new TouchstoneError('IMPORT_PARSE_FAILED', 'MinerU did not produce a zip archive');
    }
    // 产物统一解到临时目录的子目录里，退出时随 job 目录一起清掉。
    const dest = `${dir}/extracted`;
    await deps.io.ensureDir(dest);
    await deps.io.extractArchive(archive, dest);

    const files = await deps.io.listFiles(dest);
    const middle = files.find((file) => MIDDLE_JSON.test(file));
    const markdownFile = files.find((file) => /\.md$/i.test(file));
    if (!markdownFile) {
      throw new TouchstoneError('IMPORT_PARSE_FAILED', 'MinerU did not produce Markdown');
    }
    if (!middle) {
      // 没有 Middle JSON 就没有结构真值，不能只信 Markdown 自报。
      throw new TouchstoneError(
        'IMPORT_PARSE_FAILED',
        'MinerU did not produce Middle JSON; structure cannot be verified',
      );
    }

    const warnings: string[] = [];
    let blocks: PdfEngineResult['blocks'] = [];
    try {
      blocks = blocksFromMiddleJson(JSON.parse(await deps.io.readText(middle)));
    } catch {
      warnings.push('MinerU 的 Middle JSON 无法解析，块级结构校验已跳过');
    }

    const assets: ImportAsset[] = [];
    for (const file of files) {
      if (!IMAGE_EXT.test(file)) continue;
      assets.push({
        name: basename(file),
        bytes: await deps.io.readBytes(file),
        mediaType: mediaTypeOf(file),
      });
    }
    const normalized = normalizeMineruImageRefs(
      await deps.io.readText(markdownFile),
      assets.map((asset) => asset.name),
    );
    return {
      markdown: normalized.markdown,
      blocks,
      assets,
      warnings,
      unresolvedRefs: normalized.unresolvedRefs,
    };
  }

  function collectGaps(
    blocks: PdfEngineResult['blocks'],
    assets: readonly ImportAsset[],
  ): {
    unmeasured: UnmeasuredMetric[];
    limitations: CoverageLimitation[];
  } {
    // 引擎不给链接目标，只能按"可能有但测不到"处理，不允许记 0。
    const unmeasured: UnmeasuredMetric[] = [{ metric: 'links', reason: 'unreachable' }];
    const limitations: CoverageLimitation[] = [];
    if (hasUnstructuredTable(blocks)) {
      for (const metric of ['tables', 'tableRows', 'tableCells'] as const) {
        unmeasured.push({ metric, reason: 'unreachable' });
      }
      limitations.push({
        metric: 'tables',
        detail: '引擎没有给出表格结构，行数与单元格数不可测',
      });
    }
    if (imageBlockCount(blocks) > 0 && assets.length === 0) {
      unmeasured.push({ metric: 'images', reason: 'unreachable' });
      limitations.push({
        metric: 'images',
        detail: '引擎识别出图片块，但没有落出图片资产',
      });
    }
    return { unmeasured: dedupe(unmeasured), limitations };
  }

  return {
    id: 'mineru',

    async isAvailable() {
      const result = await availability();
      return {
        available: result.available,
        ...(result.version ? { version: result.version } : {}),
        ...(result.reason ? { reason: result.reason } : {}),
      };
    },

    async parse(input) {
      assertOriginalsPath(input.path);
      const probe = await availability();
      if (!probe.available || !probe.bin) {
        throw new TouchstoneError(
          'IMPORT_PARSE_FAILED',
          probe.reason ?? 'MinerU is unavailable; cannot parse in forced mode',
        );
      }

      const { tier, ocrMode, remote } = currentOptions();
      if (remote && deps.io.statSize) {
        const bytes = await deps.io.statSize(input.path);
        if (bytes > MINERU_REMOTE_MAX_BYTES) {
          throw new TouchstoneError(
            'IMPORT_PARSE_FAILED',
            'File exceeds MinerU official API 200MB per-file limit; use local parsing or split the document',
          );
        }
      }
      if (ocrMode === 'ocr' && !remote) {
        const size = deps.io.statSize ? await deps.io.statSize(input.path).catch(() => null) : null;
        if (size === null || size >= MINERU_OCR_GUARD_MIN_BYTES) {
          const bytes = await deps.io.readBytes(input.path).catch(() => null);
          const pages = bytes ? countPdfPages(bytes) : null;
          if (pages !== null && pages > MINERU_OCR_MAX_PAGES) {
            throw new TouchstoneError(
              'IMPORT_PARSE_FAILED',
              `PDF has ${pages} pages; forced OCR is expected to exceed the 30-minute limit; set OCR mode to "Auto" or "Text layer", or split the document before importing`,
            );
          }
        }
      }

      const jobId = `${input.sha256.slice(0, 16) || 'job'}-${(deps.now ?? Date.now)()}`;
      const outDir = `${MINERU_TMP_ROOT}/${jobId}`;
      await deps.io.ensureDir(outDir);

      try {
        let outcome;
        try {
          outcome = await deps.run({
            bin: probe.bin,
            args: mineruParseArgs(input.path, outDir, { tier, ocrMode, remote }),
            cwd: outDir,
            env: { [MINERU_TELEMETRY_ENV]: '1' },
            timeoutMs: deps.timeoutMs ?? MINERU_TIMEOUT_MS,
          });
        } catch (error) {
          throw new TouchstoneError(
            'IMPORT_PARSE_FAILED',
            `MinerU execution failed: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
        if (outcome.code !== 0) {
          // 只记退出码，不把 stdout/stderr 写进错误信息：里面可能带正文。
          throw new TouchstoneError(
            'IMPORT_PARSE_FAILED',
            `MinerU parsing failed (exit code ${outcome.code}); see the job log`,
          );
        }

        const output = await readOutputs(outDir);
        const audit = auditBlocks(output.markdown, output.blocks);
        const gaps = collectGaps(output.blocks, output.assets);
        return {
          markdown: output.markdown,
          blocks: output.blocks,
          assets: output.assets,
          source: audit.source,
          blockTypes: audit.blockTypes,
          warnings: [...output.warnings, ...audit.warnings],
          limitations: [...audit.limitations, ...gaps.limitations],
          unmeasured: gaps.unmeasured,
          ...(output.unresolvedRefs.length > 0 ? { unresolvedRefs: output.unresolvedRefs } : {}),
          engine: {
            id: 'mineru',
            version: probe.version ?? deps.version ?? MINERU_FALLBACK_VERSION,
            mode: deps.mode ?? `${tier}/${ocrMode}${remote ? '/remote' : ''}`,
          },
        };
      } finally {
        await deps.io.removeDir(outDir);
      }
    },
  };
}
