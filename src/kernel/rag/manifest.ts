import type { RagChunk, RagManifest, RagManifestDoc } from './types';

export const RAG_INDEX_VERSION = '1';

export interface ManifestInput {
  model: string;
  dim: number;
  fingerprint: string;
  builtAt: string;
  chunks: readonly RagChunk[];
  docs: readonly RagManifestDoc[];
}

export function buildManifest(input: ManifestInput): RagManifest {
  const activeDocs = input.docs.filter((doc) => !doc.tombstone);
  return {
    version: 1,
    indexVersion: RAG_INDEX_VERSION,
    model: input.model,
    dim: input.dim,
    chunkCount: input.chunks.length,
    docCount: activeDocs.length,
    builtAt: input.builtAt,
    fingerprint: input.fingerprint,
    docs: input.docs.map((doc) => ({ ...doc })),
  };
}

export interface ManifestValidation {
  ok: boolean;
  errors: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 运行时校验 manifest（磁盘 JSON 不可信）：字段、计数与 docs 一致性。 */
export function validateManifest(value: unknown): ManifestValidation {
  const errors: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ['manifest 不是对象'] };
  if (value.version !== 1) errors.push(`version 必须为 1（当前 ${String(value.version)}）`);
  for (const field of ['indexVersion', 'model', 'builtAt', 'fingerprint'] as const) {
    if (typeof value[field] !== 'string' || value[field].trim() === '') {
      errors.push(`${field} 必须是非空字符串`);
    }
  }
  for (const field of ['dim', 'chunkCount', 'docCount'] as const) {
    if (typeof value[field] !== 'number' || !Number.isInteger(value[field]) || value[field] < 0) {
      errors.push(`${field} 必须是非负整数`);
    }
  }
  if (!Array.isArray(value.docs)) {
    errors.push('docs 必须是数组');
  } else {
    let totalChunks = 0;
    let activeDocs = 0;
    for (const raw of value.docs) {
      if (!isRecord(raw)) {
        errors.push('docs 条目必须是对象');
        continue;
      }
      if (typeof raw.docId !== 'string' || raw.docId === '') errors.push('docs.docId 缺失');
      if (typeof raw.title !== 'string') errors.push('docs.title 必须是字符串');
      if (typeof raw.contentHash !== 'string') errors.push('docs.contentHash 必须是字符串');
      if (typeof raw.chunks !== 'number' || !Number.isInteger(raw.chunks) || raw.chunks < 0) {
        errors.push('docs.chunks 必须是非负整数');
      } else {
        totalChunks += raw.chunks;
      }
      if (typeof raw.tombstone !== 'boolean') errors.push('docs.tombstone 必须是布尔值');
      else if (!raw.tombstone) activeDocs += 1;
    }
    if (typeof value.chunkCount === 'number' && totalChunks !== value.chunkCount) {
      errors.push(`chunkCount=${value.chunkCount} 与 docs 块数和 ${totalChunks} 不一致`);
    }
    if (typeof value.docCount === 'number' && activeDocs !== value.docCount) {
      errors.push(`docCount=${value.docCount} 与有效文档数 ${activeDocs} 不一致`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export interface RebuildPlan {
  /** 需要重新嵌入的文档；其余复用旧块与旧向量。 */
  rebuildDocIds: string[];
  /** 旧索引中已消失、需要墓碑化的文档。 */
  tombstoned: string[];
  /** 模型或维度变化导致全量重建。 */
  fullRebuild: boolean;
}

/**
 * 增量计划：模型/维度变化 → 全量；否则按 contentHash 找出新增或变化文档，
 * 并把旧索引里有、当前已不存在的文档标记为墓碑。
 */
export function planIncrementalRebuild(input: {
  previous: RagManifest | null;
  currentDocs: ReadonlyArray<{ docId: string; contentHash: string }>;
  model: string;
  dim: number | null;
}): RebuildPlan {
  const previous = input.previous;
  const fullRebuild =
    !previous ||
    previous.model !== input.model ||
    (input.dim !== null && previous.dim !== input.dim);
  if (fullRebuild) {
    return {
      rebuildDocIds: input.currentDocs.map((doc) => doc.docId),
      tombstoned: previous ? previous.docs.map((doc) => doc.docId) : [],
      fullRebuild: true,
    };
  }
  const previousById = new Map(previous.docs.map((doc) => [doc.docId, doc]));
  const currentIds = new Set(input.currentDocs.map((doc) => doc.docId));
  const rebuildDocIds = input.currentDocs
    .filter((doc) => {
      const old = previousById.get(doc.docId);
      return !old || old.tombstone || old.contentHash !== doc.contentHash;
    })
    .map((doc) => doc.docId);
  const tombstoned = previous.docs
    .filter((doc) => !doc.tombstone && !currentIds.has(doc.docId))
    .map((doc) => doc.docId);
  return { rebuildDocIds, tombstoned, fullRebuild: false };
}
