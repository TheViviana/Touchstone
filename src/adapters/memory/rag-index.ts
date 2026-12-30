import { TouchstoneError, fnv1a64, validateManifest } from '@kernel';
import type { RagChunk, RagIndexStatus, RagManifest, VectorHit } from '@kernel';
import type { LoadedIndexData, VectorIndexPort } from '@ports';

export interface MemoryVectorIndexOptions {
  strategy?: string;
}

function emptyStatus(): RagIndexStatus {
  return {
    chunks: 0,
    dim: 0,
    indexVersion: '',
    model: '',
    builtAt: '',
    docCount: 0,
    drift: false,
    loadedFp: '',
    chunksFileFp: '',
    strategy: 'builtin-bm25-vector-rrf',
    lastError: null,
    loadMs: 0,
  };
}

function dot(a: ArrayLike<number>, aOffset: number, b: ArrayLike<number>, dim: number): number {
  let sum = 0;
  for (let index = 0; index < dim; index += 1) sum += a[aOffset + index]! * b[index]!;
  return sum;
}

/**
 * 内存向量索引（浏览器预览与单测）：与 Rust 实现同一契约——
 * 提交时校验 manifest/块数/向量长度，查询平坦余弦，保留旧索引直到新提交成功。
 */
export function createMemoryVectorIndex(options: MemoryVectorIndexOptions = {}): VectorIndexPort {
  let stored: { manifest: RagManifest; chunks: RagChunk[]; vectors: Float32Array } | null = null;
  let status = emptyStatus();
  if (options.strategy) status = { ...status, strategy: options.strategy };
  const strategy = options.strategy ?? 'builtin-bm25-vector-rrf';

  async function reload() {
    if (!stored) {
      status = { ...emptyStatus(), strategy };
      return { ...status };
    }
    const fp = fnv1a64(`${stored.manifest.fingerprint}:${stored.chunks.length}`);
    status = {
      chunks: stored.chunks.length,
      dim: stored.manifest.dim,
      indexVersion: stored.manifest.indexVersion,
      model: stored.manifest.model,
      builtAt: stored.manifest.builtAt,
      docCount: stored.manifest.docCount,
      drift: false,
      loadedFp: fp,
      chunksFileFp: fp,
      strategy,
      lastError: null,
      loadMs: 0,
    };
    return { ...status };
  }

  return {
    async status() {
      return { ...status };
    },

    async reload() {
      return reload();
    },

    async commit({ manifest, chunks, vectors }) {
      const next: RagManifest = {
        ...manifest,
        fingerprint: fnv1a64(
          `${chunks.map((chunk) => chunk.id).join('|')}:${vectors.length}:${manifest.builtAt}`,
        ),
      };
      const validation = validateManifest(next);
      if (!validation.ok) {
        throw new TouchstoneError(
          'STATE_INVALID',
          `Invalid index manifest: ${validation.errors[0]}`,
        );
      }
      if (vectors.length !== next.chunkCount * next.dim) {
        throw new TouchstoneError(
          'STATE_INVALID',
          `Vector length mismatch: expected ${next.chunkCount * next.dim}, got ${vectors.length}`,
        );
      }
      if (chunks.length !== next.chunkCount) {
        throw new TouchstoneError('STATE_INVALID', 'Chunk count does not match the manifest');
      }
      stored = {
        manifest: next,
        chunks: chunks.map((chunk) => ({ ...chunk })),
        vectors: new Float32Array(vectors),
      };
      return reload();
    },

    async search({ vector, topK }) {
      if (topK === 0 || topK > 200) {
        throw new TouchstoneError('STATE_INVALID', 'topK must be between 1 and 200');
      }
      if (!stored || stored.chunks.length === 0) return [];
      const { manifest, chunks, vectors } = stored;
      if (manifest.dim !== vector.length) {
        throw new TouchstoneError(
          'STATE_INVALID',
          `Query dimension mismatch: index is ${manifest.dim}-dimensional, query is ${vector.length}-dimensional`,
        );
      }
      const scored: Array<{ chunkId: string; score: number; position: number }> = [];
      for (let position = 0; position < chunks.length; position += 1) {
        scored.push({
          chunkId: chunks[position]!.id,
          score: dot(vectors, position * manifest.dim, vector, manifest.dim),
          position,
        });
      }
      scored.sort((a, b) => b.score - a.score || a.position - b.position);
      return scored.slice(0, topK).map((item) => ({ chunkId: item.chunkId, score: item.score }));
    },

    async load(): Promise<LoadedIndexData | null> {
      if (!stored) return null;
      return {
        manifest: { ...stored.manifest, docs: stored.manifest.docs.map((doc) => ({ ...doc })) },
        chunks: stored.chunks.map((chunk) => ({ ...chunk })),
        vectors: new Float32Array(stored.vectors),
      };
    },
  };
}

export function createEmptyVectorStatus(): RagIndexStatus {
  return emptyStatus();
}

export type { VectorHit };
