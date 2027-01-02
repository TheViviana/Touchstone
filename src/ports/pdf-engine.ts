import type {
  CoverageBlock,
  CoverageBlockType,
  CoverageCounts,
  CoverageLimitation,
  PdfPreflightResult,
  UnmeasuredMetric,
} from '@kernel';
import type { ImportAsset } from './importer';

export type PdfEngineId = 'builtin' | 'mineru';
/** 三档配置：`auto` 先预检再整书路由，回退必须写 warning（ADR 0012 / 0104）。 */
export type PdfEngineMode = 'builtin' | 'mineru' | 'auto';

/** 引擎块与 kernel 的块口径同一份定义，避免两套字段。 */
export type PdfEngineBlock = CoverageBlock;

export interface PdfEngineResult {
  markdown: string;
  blocks: PdfEngineBlock[];
  assets: ImportAsset[];
  /** 源侧计数，必须来自引擎块，不得从 Markdown 反推。 */
  source: CoverageCounts;
  /** 按块类型计数（含未知类型）；仅外部引擎提供。 */
  blockTypes?: Partial<Record<CoverageBlockType, number>>;
  warnings: string[];
  limitations: CoverageLimitation[];
  unmeasured: UnmeasuredMetric[];
  /** 引擎无法映射到落盘资产的本地图片引用。 */
  unresolvedRefs?: string[];
  engine: { id: PdfEngineId; version: string; mode?: string };
}

export interface PdfEngineAvailability {
  available: boolean;
  version?: string;
  /** 不可用原因必须是可操作的中文提示（未安装、版本超窗口、探针失败）。 */
  reason?: string;
}

export interface PdfParseEngine {
  readonly id: PdfEngineId;
  isAvailable(): Promise<PdfEngineAvailability>;
  /** 可选预检：仅内置引擎提供；缺失时 `auto` 保持旧的“探测通过即用 MinerU”策略。 */
  preflight?(input: { path: string; sha256: string }): Promise<PdfPreflightResult>;
  parse(input: { path: string; sha256: string; timeoutMs?: number }): Promise<PdfEngineResult>;
}

export interface PdfEngineSelection {
  mode: PdfEngineMode;
  builtin: PdfParseEngine;
  /** 外部引擎未接入时缺省：`mineru` 档报错，`auto` 档回退内置并写 warning。 */
  mineru?: PdfParseEngine;
}
