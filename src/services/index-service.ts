import {
  TouchstoneError,
  buildManifest,
  chunkConfigFingerprint,
  chunkDocument,
  chunkIndexText,
  fnv1a64,
  planIncrementalRebuild,
  toRebuildSummary,
  toTouchstoneError,
} from '@kernel';
import type { ChunkOptions, RagChunk, RagManifest, RagManifestDoc } from '@kernel';
import type {
  Clock,
  EmbeddingPort,
  IndexMaintenancePort,
  IndexMaintenanceService,
  IndexRebuildReport,
  MaintenanceDoc,
  MaintenanceHealth,
  PublishStorage,
  RebuildInput,
  VectorIndexPort,
} from '@ports';

export interface IndexServiceDeps {
  storage: PublishStorage;
  embedding: EmbeddingPort;
  vectorIndex: VectorIndexPort;
  clock: Clock;
  model: string;
  chunkOptions: () => ChunkOptions;
  docsDir?: string;
  rebuildTimeoutMs?: number;
}

interface PublishedDoc {
  docId: string;
  noteId: string | null;
  title: string;
  contentHash: string;
  text: string;
}

const DEFAULT_DOCS_DIR = 'custom-documents';
const PUBLISH_TIMEOUT_MS = 180_000;

function normalizeVector(vector: number[]): number[] {
  let norm = 0;
  for (const value of vector) norm += value * value;
  const length = Math.sqrt(norm);
  if (length === 0) return vector.slice();
  return vector.map((value) => value / length);
}

function raceAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new TouchstoneError('CANCELLED', '索引重建已取消'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => {
      reject(new TouchstoneError('CANCELLED', '索引重建已取消'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(toTouchstoneError(error));
      },
    );
  });
}

function parseNoteId(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const match = /^touchstone:\/\/note\/(.+)$/.exec(url.trim());
  return match ? match[1]! : null;
}

async function readPublishedDocs(
  storage: PublishStorage,
  docsDir: string,
): Promise<PublishedDoc[]> {
  const files = await storage.list(docsDir);
  const docs: PublishedDoc[] = [];
  for (const file of files) {
    if (!file.endsWith('.json')) continue;
    const raw = await storage.read(`${docsDir}/${file}`);
    if (raw === null) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new TouchstoneError('RAG_VERIFY_FAILED', `发布文档不是合法 JSON：${file}`);
    }
    const record = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as Record<
      string,
      unknown
    >;
    const title = typeof record.title === 'string' ? record.title : '';
    const text = typeof record.pageContent === 'string' ? record.pageContent : '';
    const docId = file.replace(/\.json$/i, '');
    docs.push({
      docId,
      noteId: parseNoteId(record.url),
      title: title.trim() || docId,
      contentHash: fnv1a64(text),
      text,
    });
  }
  return docs.sort((a, b) => a.docId.localeCompare(b.docId));
}

/** 把「读发布文档 → 切块 → 嵌入 → 原子提交」编排成单次重建；失败不替换旧索引。 */
export function createIndexService(deps: IndexServiceDeps): IndexMaintenanceService {
  const docsDir = deps.docsDir ?? DEFAULT_DOCS_DIR;

  async function rebuild(input?: { signal?: AbortSignal }): Promise<IndexRebuildReport> {
    const started = Date.now();
    const signal = input?.signal;
    if (signal?.aborted) throw new TouchstoneError('CANCELLED', '索引重建已取消');
    const docs = await readPublishedDocs(deps.storage, docsDir);
    // 一次重建内固定同一份切块配置：计划、切块与 manifest 指纹必须来自同一快照。
    const chunkOptions = deps.chunkOptions();
    const chunkConfig = chunkConfigFingerprint(chunkOptions);
    const previous = await deps.vectorIndex.load().catch(() => null);
    const plan = planIncrementalRebuild({
      previous: previous?.manifest ?? null,
      currentDocs: docs.map((doc) => ({
        docId: doc.docId,
        contentHash: doc.contentHash,
        title: doc.title,
      })),
      model: deps.model,
      dim: previous?.manifest.dim ?? null,
      chunkConfig,
    });

    const chunks: RagChunk[] = [];
    const vectors: number[] = [];
    let dim = previous?.manifest.dim ?? 0;
    let embeddedModel = deps.model;
    let rebuiltDocs = 0;

    const previousRows = new Map<string, { chunk: RagChunk; vector: number[] }[]>();
    if (previous) {
      for (let position = 0; position < previous.chunks.length; position += 1) {
        const chunk = previous.chunks[position]!;
        const base = position * previous.manifest.dim;
        const row = Array.from(previous.vectors.slice(base, base + previous.manifest.dim));
        const list = previousRows.get(chunk.docId) ?? [];
        list.push({ chunk, vector: row });
        previousRows.set(chunk.docId, list);
      }
    }

    for (const doc of docs) {
      if (signal?.aborted) throw new TouchstoneError('CANCELLED', '索引重建已取消');
      const reusable =
        !plan.fullRebuild && !plan.rebuildDocIds.includes(doc.docId)
          ? previousRows.get(doc.docId)
          : undefined;
      if (reusable) {
        for (const row of reusable) {
          chunks.push(row.chunk);
          vectors.push(...row.vector);
        }
        continue;
      }
      rebuiltDocs += 1;
      const docChunks = chunkDocument({
        ...chunkOptions,
        docId: doc.docId,
        noteId: doc.noteId,
        title: doc.title,
        text: doc.text,
      });
      if (docChunks.length === 0) continue;
      let embedded: { vectors: number[][]; model: string; dim: number };
      try {
        embedded = await raceAbort(
          deps.embedding.embed({
            texts: docChunks.map((chunk) => chunkIndexText(chunk)),
            signal,
          }),
          signal,
        );
      } catch (error) {
        throw toTouchstoneError(error);
      }
      if (embedded.vectors.length !== docChunks.length) {
        throw new TouchstoneError(
          'RAG_VERIFY_FAILED',
          `嵌入条数不一致：${doc.docId} 期望 ${docChunks.length}，实际 ${embedded.vectors.length}`,
        );
      }
      if (dim === 0) dim = embedded.dim;
      if (embedded.dim !== dim) {
        throw new TouchstoneError(
          'RAG_VERIFY_FAILED',
          `嵌入维度变化：原 ${dim} 维，当前 ${embedded.dim} 维，请全量重建`,
        );
      }
      embeddedModel = embedded.model;
      for (let index = 0; index < docChunks.length; index += 1) {
        chunks.push(docChunks[index]!);
        vectors.push(...normalizeVector(embedded.vectors[index]!));
      }
    }

    const chunkCounts = new Map<string, number>();
    for (const chunk of chunks) {
      chunkCounts.set(chunk.docId, (chunkCounts.get(chunk.docId) ?? 0) + 1);
    }
    const manifestDocs: RagManifestDoc[] = docs.map((doc) => ({
      docId: doc.docId,
      noteId: doc.noteId,
      title: doc.title,
      contentHash: doc.contentHash,
      chunks: chunkCounts.get(doc.docId) ?? 0,
      tombstone: false,
    }));
    if (previous) {
      for (const tombstoneId of plan.tombstoned) {
        if (docs.some((doc) => doc.docId === tombstoneId)) continue;
        const old = previous.manifest.docs.find((doc) => doc.docId === tombstoneId);
        manifestDocs.push({
          docId: tombstoneId,
          noteId: old?.noteId ?? null,
          title: old?.title ?? tombstoneId,
          contentHash: old?.contentHash ?? '',
          chunks: 0,
          tombstone: true,
        });
      }
    }

    if (chunks.length === 0) dim = 0;
    const manifest: RagManifest = buildManifest({
      model: embeddedModel,
      dim,
      fingerprint: '',
      builtAt: deps.clock.now(),
      chunks,
      docs: manifestDocs,
      chunkConfig,
    });
    await deps.vectorIndex.commit({
      manifest,
      chunks,
      vectors: Float32Array.from(vectors),
    });
    return {
      chunks: chunks.length,
      docs: docs.length,
      dim,
      rebuiltDocs,
      tombstoned: plan.tombstoned.length,
      fullRebuild: plan.fullRebuild,
      elapsedMs: Date.now() - started,
    };
  }

  async function loadData() {
    try {
      return await deps.vectorIndex.load();
    } catch {
      return null;
    }
  }

  return {
    rebuild,

    status: () => deps.vectorIndex.status(),

    reload: () => deps.vectorIndex.reload(),

    async health(): Promise<MaintenanceHealth> {
      const status = await deps.vectorIndex.status();
      return {
        chunks: status.chunks,
        drift: status.drift,
        chunksFileFp: status.chunksFileFp,
        loadedFp: status.loadedFp,
      };
    },

    async docs(): Promise<MaintenanceDoc[]> {
      const data = await loadData();
      if (!data) return [];
      const counts = new Map<string, number>();
      for (const chunk of data.chunks) {
        counts.set(chunk.docId, (counts.get(chunk.docId) ?? 0) + 1);
      }
      return data.manifest.docs
        .filter((doc) => !doc.tombstone)
        .map((doc) => ({ title: doc.title, chunks: counts.get(doc.docId) ?? doc.chunks }));
    },
  };
}

/**
 * 把索引服务包成发布事务与设置页共用的 `IndexMaintenancePort`：
 * - rebuild 固定工作区索引，忽略外部目录/命令参数，只保留超时口径；
 * - 超时或取消都抛错，由发布校验器统一映射 `RAG_PUBLISH_FAILED`。
 */
export function createIndexMaintenance(
  service: IndexMaintenanceService,
  options: { timeoutMs?: number } = {},
): IndexMaintenancePort {
  const timeoutMs = options.timeoutMs ?? PUBLISH_TIMEOUT_MS;
  return {
    async rebuild(input?: RebuildInput) {
      void input;
      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
      try {
        const report = await service.rebuild({ signal: controller.signal });
        return {
          exitCode: 0,
          stdout: JSON.stringify(report),
          stderr: '',
          summary: toRebuildSummary(report) ?? undefined,
        };
      } catch (error) {
        if (timedOut) {
          throw new TouchstoneError('RAG_PUBLISH_FAILED', `索引重建超时（${timeoutMs}ms）`);
        }
        throw error;
      } finally {
        clearTimeout(timer);
      }
    },

    async reload() {
      const status = await service.reload();
      return { reloaded: true, loadedFp: status.loadedFp };
    },

    health: () => service.health(),
    docs: () => service.docs(),
    status: () => service.status(),
  };
}
