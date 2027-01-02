import type {
  CoverageBlockType,
  CoverageCounts,
  CoverageLimitation,
  CoverageReport,
  Note,
  OcrSummary,
  RemovedBlock,
  UnmeasuredMetric,
} from '@kernel';

/**
 * 导入器产出的二进制资产（图片等）。
 * `name` 是导入器写进 Markdown 的引用名（如 `image-1.png`）；服务写盘后把引用改写为
 * `attachments/<sha256>.<ext>`，因此导入器不需要自己算哈希或决定最终路径。
 */
export interface ImportAsset {
  name: string;
  bytes: Uint8Array;
  mediaType?: string;
}

export interface WrittenAttachment {
  path: string;
  sha256: string;
}

export interface ImportInput {
  path: string;
  sha256: string;
  originalPath: string;
}

export interface ImportResult {
  title: string;
  markdown: string;
  /** 源文档侧的计数（清洗前）；服务用它与输出计数算覆盖比例。 */
  source: CoverageCounts;
  assets: ImportAsset[];
  warnings: string[];
  /** 转换过程中被删掉的块（带源偏移、文本、理由），供审核时逐块确认或恢复。 */
  removedBlocks?: RemovedBlock[];
  /** 按块类型计数（含未知类型）；仅外部引擎提供。 */
  blockTypes?: Partial<Record<CoverageBlockType, number>>;
  /** 该来源测不到的指标；不得用 0 冒充"测得没丢"。 */
  unmeasured?: UnmeasuredMetric[];
  /** 导入器无法映射到落盘资产的本地引用；服务并入 brokenRefs 门禁。 */
  unresolvedRefs?: string[];
  /** OCR 摘要（ADR 0083）；服务透传到覆盖报告并参与确认闸门。 */
  ocr?: OcrSummary;
  /** 导入器自知的转换能力缺口；确认前必须先展示。 */
  limitations?: CoverageLimitation[];
  /** `mode` 记录外部引擎的解析档位（如 `pipeline`）；内置解析器不填。 */
  parser: { id: string; version: string; mode?: string };
}

export interface Importer {
  readonly kind: 'pdf' | 'html' | 'epub' | 'markdown' | 'image';
  supports(path: string): boolean;
  import(input: ImportInput): Promise<ImportResult>;
  /** 仅图片导入器实现：同批多张按文件名自然序合并为一篇（ADR 0083）。 */
  importMany?(inputs: readonly ImportInput[]): Promise<ImportResult>;
}

export interface ImporterRegistry {
  readonly list: readonly Importer[];
  find(path: string): Importer;
}

export interface ImportRecord {
  id: string;
  noteId: string;
  title: string;
  sha256: string;
  kind: Importer['kind'];
  originalPath: string;
  sourcePath: string;
  parser: { id: string; version: string; mode?: string };
  createdAt: string;
  /** 多图合批的逐页原件（工作区相对路径与哈希，ADR 0083）；单文件导入缺省。 */
  pages?: Array<{ path: string; sha256: string }>;
  /** 用户原始路径（供"重转"重建整批）；单文件导入缺省。 */
  sourcePaths?: string[];
}

export interface RetainedOriginal {
  path: string;
  sha256: string;
  created: boolean;
}

export interface ImportStore {
  retain(input: { sourcePath: string; extension: string }): Promise<RetainedOriginal>;
  readText(path: string): Promise<string>;
  readBytes(path: string): Promise<Uint8Array>;
  writeAttachment(asset: ImportAsset): Promise<WrittenAttachment>;
  /** 批次去重键：按阅读顺序以换行拼接各页哈希后取 SHA-256（ADR 0083）。 */
  hashInputs(shas: readonly string[]): Promise<string>;
  /** 读取原始文档同目录/子目录内的本地资源（HTML/Markdown 相对图片，ADR 0083）；实现见 B6。 */
  readRelated?(sourcePath: string, relative: string): Promise<Uint8Array | null>;
  findRecordByHash(sha256: string): Promise<ImportRecord | null>;
  writeRecord(record: ImportRecord): Promise<void>;
  /** 覆盖报告写到 `.touchstone/coverage/<note-id>.json`，返回工作区相对路径。 */
  writeCoverage(report: CoverageReport): Promise<{ path: string }>;
  writeStaging(note: Note): Promise<{ hash: string }>;
  /** 读回暂存笔记；不存在或已损坏时返回 null，由调用方决定报错口径。 */
  readStaging(noteId: string): Promise<Note | null>;
  /** 读回覆盖报告；尚未测量时返回 null。 */
  readCoverage(noteId: string): Promise<CoverageReport | null>;
  /** 按 `updatedAt` 倒序列出 `staging/` 下全部待审项，重启后仍可见。 */
  listStaging(): Promise<Note[]>;
  /** 丢弃暂存稿：移入 `.touchstone/trash/<timestamp>/`，原件与导入记录保留。 */
  discardStaging(noteId: string): Promise<string>;
  /** 重转要用导入记录里的原件位置；没有记录时返回 null。 */
  findRecordByNoteId(noteId: string): Promise<ImportRecord | null>;
  /**
   * 笔记删除时清理导入残留：导入记录、覆盖报告、暂存稿、该笔记独享的附件与原件。
   * 均移入回收站（30 天后自动清理）；原件与附件仍被其他笔记引用时保留。
   */
  purgeNote(input: { note: Note; otherBodies: readonly string[] }): Promise<void>;
}

/** clean 清洗器的纯文本产物：清洗后正文、用于计数的保留文本与可恢复删除块。 */
export interface CleanerResult {
  body: string;
  /** 删除块已摘除、但尚未合并断行的正文；clean 覆盖报告的源计数按它计算。 */
  sourceBody: string;
  removedBlocks: RemovedBlock[];
  mergedLines: number;
  warnings: string[];
}

export interface Cleaner {
  readonly mode: 'clean';
  clean(body: string): Promise<CleanerResult>;
}
