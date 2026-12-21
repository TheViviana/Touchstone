import type { CoverageCounts, CoverageReport, Note, RemovedBlock } from '@kernel';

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
  parser: { id: string; version: string };
}

export interface Importer {
  readonly kind: 'pdf' | 'html' | 'epub' | 'markdown';
  supports(path: string): boolean;
  import(input: ImportInput): Promise<ImportResult>;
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
  parser: { id: string; version: string };
  createdAt: string;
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
  findRecordByHash(sha256: string): Promise<ImportRecord | null>;
  writeRecord(record: ImportRecord): Promise<void>;
  /** 覆盖报告写到 `.touchstone/coverage/<note-id>.json`，返回工作区相对路径。 */
  writeCoverage(report: CoverageReport): Promise<{ path: string }>;
  writeStaging(note: Note): Promise<{ hash: string }>;
  /** 读回暂存笔记；不存在或已损坏时返回 null，由调用方决定报错口径。 */
  readStaging(noteId: string): Promise<Note | null>;
  /** 读回覆盖报告；尚未测量时返回 null。 */
  readCoverage(noteId: string): Promise<CoverageReport | null>;
}

export interface Cleaner {
  readonly mode: 'fidelity' | 'clean';
  clean(input: {
    body: string;
    noteId: string;
    origin: 'import' | 'manual';
  }): Promise<CoverageReport>;
}
