/** 回忆库：两套界面各自的长期记忆，自动摘要与手动收集共用一份存储。 */
import type { KeyValueStore } from '@ports';
import { createLocalStore } from './local-store';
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

const MAX_MEMORIES = 12;
const MAX_CONTEXT_CHARS = 4000;

export type MemoryState = Record<AssistantScope, MemoryEntry[]>;

export interface MemoryStore {
  subscribe(listener: () => void): () => void;
  get(scope: AssistantScope): MemoryEntry[];
  setAuto(scope: AssistantScope, text: string): void;
  collect(scope: AssistantScope, text: string): MemoryEntry | null;
  remove(scope: AssistantScope, id: string): void;
  context(scope: AssistantScope): string;
}

function parseMemoryList(scope: AssistantScope, value: unknown): MemoryEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item): MemoryEntry | null => {
      const raw = (item ?? {}) as Partial<MemoryEntry>;
      const text = str(raw.text, 1000);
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
    .slice(0, MAX_MEMORIES);
}

export function createMemoryStore(backend: KeyValueStore): MemoryStore {
  const memoryStoreData = createLocalStore<MemoryState>(
    backend,
    'touchstone.memories.v1',
    () => ({ editor: [], chat: [] }),
    (value) => {
      const source = (value ?? {}) as Partial<Record<AssistantScope, unknown>>;
      return {
        editor: parseMemoryList('editor', source.editor),
        chat: parseMemoryList('chat', source.chat),
      };
    },
  );

  return {
    subscribe: memoryStoreData.subscribe,
    get(scope: AssistantScope): MemoryEntry[] {
      return memoryStoreData.get()[scope];
    },
    setAuto(scope: AssistantScope, text: string): void {
      const clean = text.trim().slice(0, 1000);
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
          MAX_MEMORIES,
        ),
      }));
    },
    collect(scope: AssistantScope, text: string): MemoryEntry | null {
      const clean = text.trim().slice(0, 1000);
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
        [scope]: [entry, ...current[scope]].slice(0, MAX_MEMORIES),
      }));
      return entry;
    },
    remove(scope: AssistantScope, id: string): void {
      memoryStoreData.update((current) => ({
        ...current,
        [scope]: current[scope].filter((item) => item.id !== id),
      }));
    },
    context(scope: AssistantScope): string {
      return memoryStoreData
        .get()
        [scope].map((item) => `- ${item.text}`)
        .join('\n')
        .slice(0, MAX_CONTEXT_CHARS);
    },
  };
}
