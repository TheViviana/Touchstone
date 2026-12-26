/** 回忆库：两套界面各自的长期记忆，自动摘要与手动收集共用一份存储。 */
import {
  MEMORY_CONTEXT_CHARS,
  MEMORY_LIMIT,
  MEMORY_RECALL_K,
  MEMORY_TEXT_CHARS,
  memoryTextHash,
  memoryVectorKey,
  parseMemoryVectors,
  pruneMemoryVectors,
  rankMemories,
  rankMemoriesByKeyword,
  truncateContext,
} from '@kernel';
import type { EmbeddingPort, KeyValueStore, MemoryRecordStore } from '@ports';
import { createLocalStore, readRawValue, removeRawValue, writeRawValue } from './local-store';
import { nowIso, nextId, str } from './assistant-common';
import type { AssistantScope } from './assistant-common';

export interface MemoryEntry {
  readonly id: string;
  readonly scope: AssistantScope;
  readonly text: string;
  readonly source: 'auto' | 'collected';
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type MemoryState = Record<AssistantScope, MemoryEntry[]>;
export type MemoryRecallMode = 'off' | 'keyword' | 'vector';

export interface MemoryRecallConfig {
  /** 每次调用实时读取，设置页保存后即时生效。 */
  mode: () => MemoryRecallMode;
  /** 向量召回用；缺省或失败回退关键词/全量拼接。 */
  embedding?: EmbeddingPort | null;
}

export interface MemoryStore {
  subscribe(listener: () => void): () => void;
  get(scope: AssistantScope): MemoryEntry[];
  setAuto(scope: AssistantScope, text: string): void;
  collect(scope: AssistantScope, text: string): MemoryEntry | null;
  remove(scope: AssistantScope, id: string): void;
  /** 同步拼接（无 query 或关键词排序），供兼容调用方使用。 */
  context(scope: AssistantScope, query?: string): string;
  /** 异步召回：vector 模式先算/读向量缓存，失败回退关键词；无 query 全量拼接。 */
  contextFor(scope: AssistantScope, query?: string): Promise<string>;
  configureRecall(config: MemoryRecallConfig): void;
  /** 首次从工作区文件载入（含旧 KV 一次性迁移）完成。 */
  ready(): Promise<void>;
  /** 等待已排队的持久化写入落盘（测试与退出前使用）。 */
  flush(): Promise<void>;
}

export interface MemoryStoreOptions {
  /** 工作区文件存储；缺省时保持旧 KV 路径（测试/旧数据只读兼容）。 */
  recordStore?: MemoryRecordStore;
  /** 向量缓存后端，缺省复用传入的 KeyValueStore。 */
  cache?: KeyValueStore;
}

const LEGACY_KEY = 'touchstone.memories.v1';
const VECTOR_KEY = 'touchstone.memory.vectors.v1';

function parseMemoryList(scope: AssistantScope, value: unknown): MemoryEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item): MemoryEntry | null => {
      const raw = (item ?? {}) as Partial<MemoryEntry>;
      const text = str(raw.text, MEMORY_TEXT_CHARS);
      if (!text) return null;
      const at = str(raw.updatedAt, 40) || nowIso();
      return {
        id: str(raw.id, 80) || nextId('mem'),
        scope,
        text,
        source: raw.source === 'auto' ? 'auto' : 'collected',
        createdAt: str(raw.createdAt, 40) || at,
        updatedAt: at,
      };
    })
    .filter((item): item is MemoryEntry => item !== null)
    .slice(0, MEMORY_LIMIT);
}

function parseMemoryState(raw: unknown): MemoryState {
  const source = (raw ?? {}) as Partial<Record<AssistantScope, unknown>>;
  return {
    editor: parseMemoryList('editor', source.editor),
    chat: parseMemoryList('chat', source.chat),
  };
}

function parseRawState(raw: string | null): MemoryState | null {
  if (raw === null) return null;
  try {
    return parseMemoryState(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

function serializeState(state: MemoryState): string {
  return JSON.stringify({ editor: state.editor, chat: state.chat });
}

function hasEntries(state: MemoryState): boolean {
  return state.editor.length > 0 || state.chat.length > 0;
}

interface RecallSession {
  readonly backend: KeyValueStore;
  readonly getState: () => MemoryState;
  readonly waitReady: () => Promise<void>;
}

function createRecall(config: { current: MemoryRecallConfig }, session: RecallSession) {
  const vectorKeyOf = (entry: MemoryEntry): string =>
    memoryVectorKey(entry.id, memoryTextHash(entry.text));

  function loadVectors(): Record<string, number[]> {
    return parseMemoryVectors(readRawValue(session.backend, VECTOR_KEY));
  }

  function saveVectors(vectors: Record<string, number[]>, entries: readonly MemoryEntry[]): void {
    writeRawValue(
      session.backend,
      VECTOR_KEY,
      JSON.stringify(pruneMemoryVectors(vectors, entries)),
    );
  }

  async function ensureVectors(
    entries: readonly MemoryEntry[],
    embedding: EmbeddingPort,
  ): Promise<Record<string, number[]> | null> {
    const vectors = loadVectors();
    const missing = entries.filter((entry) => !vectors[vectorKeyOf(entry)]);
    if (missing.length === 0) return vectors;
    const result = await embedding.embed({ texts: missing.map((entry) => entry.text) });
    if (!Array.isArray(result.vectors) || result.vectors.length !== missing.length) return null;
    let changed = false;
    missing.forEach((entry, index) => {
      const vector = result.vectors[index];
      if (!Array.isArray(vector) || vector.length === 0) return;
      if (!vector.every((value) => typeof value === 'number' && Number.isFinite(value))) return;
      vectors[vectorKeyOf(entry)] = vector;
      changed = true;
    });
    if (changed) saveVectors(vectors, entries);
    return vectors;
  }

  function keywordContext(entries: readonly MemoryEntry[], query: string): string {
    return truncateContext(rankMemoriesByKeyword(entries, query), MEMORY_CONTEXT_CHARS);
  }

  return {
    mode(): MemoryRecallMode {
      try {
        return config.current.mode();
      } catch {
        return 'keyword';
      }
    },

    syncContext(scope: AssistantScope, query?: string): string {
      if (this.mode() === 'off') return '';
      const entries = session.getState()[scope];
      const trimmed = (query ?? '').trim();
      if (trimmed === '') return truncateContext(entries, MEMORY_CONTEXT_CHARS);
      return keywordContext(entries, trimmed);
    },

    async contextFor(scope: AssistantScope, query?: string): Promise<string> {
      await session.waitReady();
      const mode = this.mode();
      if (mode === 'off') return '';
      const entries = session.getState()[scope];
      if (entries.length === 0) return '';
      const trimmed = (query ?? '').trim();
      if (trimmed === '') return truncateContext(entries, MEMORY_CONTEXT_CHARS);
      if (mode === 'keyword' || !config.current.embedding) return keywordContext(entries, trimmed);
      try {
        const embedding = config.current.embedding;
        const vectors = await ensureVectors(entries, embedding);
        if (!vectors) return keywordContext(entries, trimmed);
        const result = await embedding.embed({ texts: [trimmed] });
        const queryVector = result.vectors[0];
        if (!queryVector || queryVector.length === 0) return keywordContext(entries, trimmed);
        const ranked = rankMemories(entries, queryVector, vectors, MEMORY_RECALL_K);
        return truncateContext(ranked, MEMORY_CONTEXT_CHARS);
      } catch {
        return keywordContext(entries, trimmed);
      }
    },

    /** 写入后异步补算新条目向量；失败只丢向量不丢文本。 */
    warm(scope: AssistantScope): void {
      const embedding = config.current.embedding;
      if (this.mode() !== 'vector' || !embedding) return;
      const entries = session.getState()[scope];
      if (entries.length === 0) return;
      void ensureVectors(entries, embedding).catch(() => undefined);
    },
  };
}

/**
 * 创建长期回忆库：传入 `recordStore` 时以工作区 `assistant/memories.json` 为真相，
 * 首次载入把旧 KV `touchstone.memories.v1` 迁移到文件并清掉旧键；未传入时保持旧 KV 路径。
 */
export function createMemoryStore(
  backend: KeyValueStore,
  options: MemoryStoreOptions = {},
): MemoryStore {
  return options.recordStore
    ? createRecordBackedMemoryStore(backend, options.recordStore, options.cache ?? backend)
    : createLegacyMemoryStore(backend, options.cache ?? backend);
}

function createRecordBackedMemoryStore(
  backend: KeyValueStore,
  recordStore: MemoryRecordStore,
  cache: KeyValueStore,
): MemoryStore {
  const listeners = new Set<() => void>();
  let state: MemoryState = { editor: [], chat: [] };
  let writeChain: Promise<void> = Promise.resolve();
  const notify = (): void => {
    for (const listener of listeners) listener();
  };
  const persist = (): void => {
    const raw = serializeState(state);
    const run = (): Promise<void> => recordStore.save(raw);
    writeChain = writeChain.then(run, run).catch(() => Promise.resolve());
  };
  const readyPromise = (async () => {
    let raw: string | null;
    try {
      raw = await recordStore.load();
    } catch {
      raw = null;
    }
    const fromFile = parseRawState(raw);
    if (fromFile) {
      state = fromFile;
    } else if (raw === null) {
      const legacy = parseRawState(readRawValue(backend, LEGACY_KEY));
      if (legacy && hasEntries(legacy)) {
        state = legacy;
        try {
          await recordStore.save(serializeState(state));
          removeRawValue(backend, LEGACY_KEY);
        } catch {
          // 写文件失败时保留旧键与内存值，下次启动再试，不丢用户回忆。
        }
      }
    }
    notify();
  })();

  const recallConfig: { current: MemoryRecallConfig } = { current: { mode: () => 'keyword' } };
  const remember = createRecall(recallConfig, {
    backend: cache,
    getState: () => state,
    waitReady: () => readyPromise,
  });

  function commit(next: MemoryState, warmScope?: AssistantScope): void {
    state = next;
    notify();
    persist();
    if (warmScope) remember.warm(warmScope);
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get(scope) {
      return state[scope];
    },
    setAuto(scope, text) {
      const clean = text.trim().slice(0, MEMORY_TEXT_CHARS);
      if (!clean) return;
      const current = state[scope];
      const existing = current.find((item) => item.source === 'auto');
      if (existing?.text === clean) return;
      const at = nowIso();
      const entry: MemoryEntry = {
        id: existing?.id ?? `auto-${scope}`,
        scope,
        text: clean,
        source: 'auto',
        createdAt: existing?.createdAt ?? at,
        updatedAt: at,
      };
      commit(
        {
          ...state,
          [scope]: [entry, ...current.filter((item) => item.source !== 'auto')].slice(
            0,
            MEMORY_LIMIT,
          ),
        },
        scope,
      );
    },
    collect(scope, text) {
      const clean = text.trim().slice(0, MEMORY_TEXT_CHARS);
      if (!clean) return null;
      const current = state[scope];
      const duplicate = current.find((item) => item.source === 'collected' && item.text === clean);
      if (duplicate) return duplicate;
      const at = nowIso();
      const entry: MemoryEntry = {
        id: nextId('mem'),
        scope,
        text: clean,
        source: 'collected',
        createdAt: at,
        updatedAt: at,
      };
      commit({ ...state, [scope]: [entry, ...current].slice(0, MEMORY_LIMIT) }, scope);
      return entry;
    },
    remove(scope, id) {
      commit({
        ...state,
        [scope]: state[scope].filter((item) => item.id !== id),
      });
    },
    context(scope, query) {
      return remember.syncContext(scope, query);
    },
    contextFor(scope, query) {
      return remember.contextFor(scope, query);
    },
    configureRecall(config) {
      recallConfig.current = config;
    },
    async ready() {
      await readyPromise;
    },
    async flush() {
      await readyPromise;
      await writeChain;
    },
  };
}

function createLegacyMemoryStore(backend: KeyValueStore, cache: KeyValueStore): MemoryStore {
  const memoryStoreData = createLocalStore<MemoryState>(
    backend,
    LEGACY_KEY,
    () => ({ editor: [], chat: [] }),
    parseMemoryState,
  );
  const readyPromise = Promise.resolve();
  const recallConfig: { current: MemoryRecallConfig } = { current: { mode: () => 'keyword' } };
  const remember = createRecall(recallConfig, {
    backend: cache,
    getState: () => memoryStoreData.get(),
    waitReady: () => readyPromise,
  });

  return {
    subscribe: memoryStoreData.subscribe,
    get(scope: AssistantScope): MemoryEntry[] {
      return memoryStoreData.get()[scope];
    },
    setAuto(scope: AssistantScope, text: string): void {
      const clean = text.trim().slice(0, MEMORY_TEXT_CHARS);
      if (!clean) return;
      const state = memoryStoreData.get();
      const existing = state[scope].find((item) => item.source === 'auto');
      if (existing?.text === clean) return;
      const at = nowIso();
      const entry: MemoryEntry = {
        id: existing?.id ?? `auto-${scope}`,
        scope,
        text: clean,
        source: 'auto',
        createdAt: existing?.createdAt ?? at,
        updatedAt: at,
      };
      memoryStoreData.update((current) => ({
        ...current,
        [scope]: [entry, ...current[scope].filter((item) => item.source !== 'auto')].slice(
          0,
          MEMORY_LIMIT,
        ),
      }));
      remember.warm(scope);
    },
    collect(scope: AssistantScope, text: string): MemoryEntry | null {
      const clean = text.trim().slice(0, MEMORY_TEXT_CHARS);
      if (!clean) return null;
      const state = memoryStoreData.get();
      const duplicate = state[scope].find(
        (item) => item.source === 'collected' && item.text === clean,
      );
      if (duplicate) return duplicate;
      const at = nowIso();
      const entry: MemoryEntry = {
        id: nextId('mem'),
        scope,
        text: clean,
        source: 'collected',
        createdAt: at,
        updatedAt: at,
      };
      memoryStoreData.update((current) => ({
        ...current,
        [scope]: [entry, ...current[scope]].slice(0, MEMORY_LIMIT),
      }));
      remember.warm(scope);
      return entry;
    },
    remove(scope: AssistantScope, id: string): void {
      memoryStoreData.update((current) => ({
        ...current,
        [scope]: current[scope].filter((item) => item.id !== id),
      }));
    },
    context(scope: AssistantScope, query?: string): string {
      return remember.syncContext(scope, query);
    },
    contextFor(scope: AssistantScope, query?: string): Promise<string> {
      return remember.contextFor(scope, query);
    },
    configureRecall(config: MemoryRecallConfig): void {
      recallConfig.current = config;
    },
    ready(): Promise<void> {
      return readyPromise;
    },
    flush(): Promise<void> {
      return readyPromise;
    },
  };
}
