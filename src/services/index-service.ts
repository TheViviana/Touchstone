import {
  CONTEXT_BLOCKS_PER_CALL,
  CONTEXT_MAX_ATTEMPTS_PER_BATCH,
  CONTEXT_MAX_TOTAL_CALLS,
  CONTEXT_MAX_TOTAL_CHARS,
  CONTEXTUAL_TEMPLATE_VERSION,
  TouchstoneError,
  buildContextCacheKey,
  buildDocContextLine,
  buildManifest,
  chunkConfigFingerprint,
  chunkDocument,
  chunkIndexText,
  extractDocLead,
  fnv1a64,
  normalizeGeneratedContext,
  planIncrementalRebuild,
  toRebuildSummary,
  toTouchstoneError,
  withContext,
  withinContextBudget,
} from '@kernel';
import type {
  ChunkOptions,
  ContextBudgetState,
  ContextualMode,
  RagChunk,
  RagManifest,
  RagManifestDoc,
} from '@kernel';
import type {
  Clock,
  ContextGeneratorPort,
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
  /** 上下文检索（ADR 0051）：默认关闭；model 档缺少生成器时按 deterministic 降级。 */
  contextual?: {
    mode: () => ContextualMode;
    generator?: ContextGeneratorPort | null;
  };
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
const CONTEXT_CACHE_PATH = '.touchstone/index/contextual-cache.json';

async function loadContextCache(storage: PublishStorage): Promise<Map<string, string>> {
  try {
    const raw = await storage.read(CONTEXT_CACHE_PATH);
    if (!raw) return new Map();
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return new Map();
    const entries: Array<[string, string]> = [];
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string' && value !== '') entries.push([key, value]);
    }
    return new Map(entries);
  } catch {
    // 缓存损坏只等于未命中，不影响重建。
    return new Map();
  }
}

function normalizeVector(vector: number[]): number[] {
  let norm = 0;
  for (const value of vector) norm += value * value;
  const length = Math.sqrt(norm);
  if (length === 0) return vector.slice();
  return vector.map((value) => value / length);
}

function raceAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted)
    return Promise.reject(new TouchstoneError('CANCELLED', 'Index rebuild cancelled'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => {
      reject(new TouchstoneError('CANCELLED', 'Index rebuild cancelled'));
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
      throw new TouchstoneError(
        'RAG_VERIFY_FAILED',
        `Published document is not valid JSON: ${file}`,
      );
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
    if (signal?.aborted) throw new TouchstoneError('CANCELLED', 'Index rebuild cancelled');
    const docs = await readPublishedDocs(deps.storage, docsDir);
    // 一次重建内固定同一份切块配置：计划、切块与 manifest 指纹必须来自同一快照。
    const chunkOptions = deps.chunkOptions();
    const contextualMode: ContextualMode = deps.contextual?.mode() ?? 'off';
    const chunkConfig = chunkConfigFingerprint(chunkOptions, contextualMode);
    const contextCache =
      contextualMode === 'model' ? await loadContextCache(deps.storage) : new Map<string, string>();
    let contextCacheDirty = false;
    const contextBudget: ContextBudgetState = {
      calls: 0,
      maxCalls: CONTEXT_MAX_TOTAL_CALLS,
      chars: 0,
      maxChars: CONTEXT_MAX_TOTAL_CHARS,
    };
    const generator = contextualMode === 'model' ? (deps.contextual?.generator ?? null) : null;

    async function resolveContexts(
      doc: PublishedDoc,
      docChunks: readonly RagChunk[],
    ): Promise<string[]> {
      const docLine = buildDocContextLine(doc.title, extractDocLead(doc.text));
      const fallback = (): string[] => docChunks.map(() => docLine);
      if (contextualMode === 'off') return docChunks.map(() => '');
      if (contextualMode === 'deterministic' || !generator) return fallback();
      const docContextHash = fnv1a64(docLine);
      const keys = docChunks.map((chunk) =>
        buildContextCacheKey(chunk.hash, docContextHash, CONTEXTUAL_TEMPLATE_VERSION),
      );
      const resolved: Array<string | undefined> = keys.map((key) => contextCache.get(key));
      const missing = keys
        .map((_, index) => index)
        .filter((index) => resolved[index] === undefined);
      // 按固定块数分批：单次请求不再携带整篇文档，避免长文输出过长/条数漂移/30s 超时。
      for (let start = 0; start < missing.length; start += CONTEXT_BLOCKS_PER_CALL) {
        if (!withinContextBudget(contextBudget)) break;
        const batch = missing.slice(start, start + CONTEXT_BLOCKS_PER_CALL);
        let batchResolved = false;
        for (
          let attempt = 0;
          attempt < CONTEXT_MAX_ATTEMPTS_PER_BATCH && !batchResolved;
          attempt += 1
        ) {
          if (!withinContextBudget(contextBudget)) break;
          contextBudget.calls += 1;
          try {
            const contexts = await raceAbort(
              generator.generate({
                title: doc.title,
                lead: extractDocLead(doc.text),
                blocks: batch.map((index) => docChunks[index]!.text),
                ...(signal ? { signal } : {}),
              }),
              signal,
            );
            if (contexts.length !== batch.length) {
              throw new TouchstoneError(
                'LLM_UNAVAILABLE',
                `Context count mismatch: expected ${batch.length}, got ${contexts.length}`,
              );
            }
            const normalized = contexts.map(normalizeGeneratedContext);
            if (normalized.some((context) => context === '')) {
              throw new TouchstoneError(
                'LLM_UNAVAILABLE',
                'Context generation returned an empty context',
              );
            }
            normalized.forEach((context, position) => {
              const index = batch[position]!;
              resolved[index] = context;
              contextCache.set(keys[index]!, context);
              contextCacheDirty = true;
              contextBudget.chars += Array.from(context).length;
            });
            batchResolved = true;
          } catch (error) {
            if (signal?.aborted) throw new TouchstoneError('CANCELLED', 'Index rebuild cancelled');
            // 单批失败在上限内重试一次；仍失败或预算用尽则本篇余下块回退确定性上下文。
            void error;
          }
        }
        if (!batchResolved) break;
      }
      return resolved.map((context) => context ?? docLine);
    }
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
      if (signal?.aborted) throw new TouchstoneError('CANCELLED', 'Index rebuild cancelled');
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
      const contexts = await resolveContexts(doc, docChunks);
      let embedded: { vectors: number[][]; model: string; dim: number };
      try {
        embedded = await raceAbort(
          deps.embedding.embed({
            texts: docChunks.map((chunk, index) =>
              withContext(chunkIndexText(chunk), contexts[index] ?? ''),
            ),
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
          `Embedding count mismatch: ${doc.docId} expected ${docChunks.length}, got ${embedded.vectors.length}`,
        );
      }
      if (dim === 0) dim = embedded.dim;
      if (embedded.dim !== dim) {
        throw new TouchstoneError(
          'RAG_VERIFY_FAILED',
          `Embedding dimension changed: was ${dim}, now ${embedded.dim}; run a full rebuild`,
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
    if (contextCacheDirty) {
      try {
        const contents = JSON.stringify(Object.fromEntries(contextCache));
        const temp = await deps.storage.writeTemp(CONTEXT_CACHE_PATH, contents);
        await deps.storage.rename(temp, CONTEXT_CACHE_PATH);
      } catch {
        // 缓存写失败不阻断已提交的索引；下次重建重新请求模型上下文。
      }
    }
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
          throw new TouchstoneError(
            'RAG_PUBLISH_FAILED',
            `Index rebuild timed out (${timeoutMs}ms)`,
          );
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
