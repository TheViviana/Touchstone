/** 内置检索引擎的领域类型（kernel 纯数据，无 IO）。 */

export interface RagChunk {
  /** 确定性块 ID：`fnv1a64(docId:ordinal:text)` 的 16 位十六进制。 */
  id: string;
  docId: string;
  noteId: string | null;
  title: string;
  /** 标题层级路径（`一、背景 / 2.1 目标`），截断到 sectionMaxChars。 */
  section: string;
  text: string;
  /** 在原文中的起止偏移（`end` 排他）。 */
  start: number;
  end: number;
  ordinal: number;
  /** 块文本的确定性哈希，用于去重与重建比较。 */
  hash: string;
}

export interface ChunkOptions {
  maxChars: number;
  minChars: number;
  overlap: number;
  sectionMaxChars: number;
}

export interface ChunkInput extends Partial<ChunkOptions> {
  docId: string;
  noteId: string | null;
  title: string;
  text: string;
}

export interface RagManifestDoc {
  docId: string;
  noteId: string | null;
  title: string;
  contentHash: string;
  chunks: number;
  tombstone: boolean;
}

export interface RagManifest {
  version: 1;
  indexVersion: string;
  model: string;
  dim: number;
  chunkCount: number;
  docCount: number;
  builtAt: string;
  fingerprint: string;
  /** 切块配置指纹；旧索引没有该字段，缺失时按"配置未知"触发一次全量重建。 */
  chunkConfig?: string;
  docs: RagManifestDoc[];
}

export interface RagIndexStatus {
  chunks: number;
  dim: number;
  indexVersion: string;
  model: string;
  builtAt: string;
  docCount: number;
  drift: boolean;
  loadedFp: string;
  chunksFileFp: string;
  strategy: string;
  lastError: string | null;
  loadMs: number;
  engine?: 'builtin' | 'external' | 'off';
}

export interface VectorHit {
  chunkId: string;
  score: number;
}

export interface RagHit {
  doc: string;
  chunk_id: string;
  text: string;
  score?: number;
  section?: string;
  rr_score?: number;
  /** 融合来源：`bm25` / `vector` / `rerank`；供可观测输出。 */
  sources?: Array<'bm25' | 'vector' | 'rerank'>;
}

export type AbstainReason = 'empty-index' | 'no-hit' | 'below-threshold' | 'engine-off';

export interface RetrievalDecision {
  abstain: boolean;
  reason: AbstainReason | null;
}

export const DEFAULT_CHUNK_OPTIONS: ChunkOptions = {
  maxChars: 700,
  minChars: 150,
  overlap: 110,
  sectionMaxChars: 1800,
};
