/**
 * 概念解释的本地存储：按笔记 id 分键，不改 Markdown 文件。
 *
 * 概念本身由正文启发式提取，随时可重算；只有用户手写的解释与
 * 手动删除的概念需要持久化，因此单独放 localStorage。
 */
import { useCallback, useEffect, useState } from 'react';

export const CONCEPT_STORAGE_PREFIX = 'touchstone.concepts.v1.';

export interface ConceptNotesState {
  notes: Record<string, string>;
  removed: string[];
}

/** 只需要读写两项，便于单测注入内存实现。 */
export type ConceptStorage = Pick<Storage, 'getItem' | 'setItem'>;
type Reader = Pick<ConceptStorage, 'getItem'>;
type Writer = Pick<ConceptStorage, 'setItem'>;

export function conceptStorageKey(noteId: string): string {
  return `${CONCEPT_STORAGE_PREFIX}${noteId}`;
}

function emptyState(): ConceptNotesState {
  return { notes: {}, removed: [] };
}

export function readConceptNotes(storage: Reader, noteId: string): ConceptNotesState {
  try {
    const raw = storage.getItem(conceptStorageKey(noteId));
    if (!raw) return emptyState();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return emptyState();
    const record = parsed as { notes?: unknown; removed?: unknown };
    const notes: Record<string, string> = {};
    if (record.notes && typeof record.notes === 'object') {
      for (const [term, text] of Object.entries(record.notes as Record<string, unknown>)) {
        if (typeof text === 'string' && text.trim()) notes[term] = text;
      }
    }
    const removed: string[] = [];
    if (Array.isArray(record.removed)) {
      for (const term of record.removed) {
        if (typeof term === 'string') removed.push(term);
      }
    }
    return { notes, removed };
  } catch {
    return emptyState();
  }
}

export function writeConceptNotes(storage: Writer, noteId: string, state: ConceptNotesState): void {
  try {
    storage.setItem(conceptStorageKey(noteId), JSON.stringify(state));
  } catch {
    // 隐私模式下写不进去也不影响阅读。
  }
}

export interface ConceptNotesApi extends ConceptNotesState {
  setNote(term: string, text: string): void;
  remove(term: string): void;
  restore(): void;
}

function defaultStorage(): ConceptStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function useConceptNotes(
  noteId: string,
  storage: ConceptStorage | null = defaultStorage(),
): ConceptNotesApi {
  const [state, setState] = useState<ConceptNotesState>(() =>
    storage ? readConceptNotes(storage, noteId) : emptyState(),
  );

  useEffect(() => {
    setState(storage ? readConceptNotes(storage, noteId) : emptyState());
  }, [noteId, storage]);

  const commit = useCallback(
    (next: ConceptNotesState) => {
      setState(next);
      if (storage) writeConceptNotes(storage, noteId, next);
    },
    [noteId, storage],
  );

  const setNote = useCallback(
    (term: string, text: string) => {
      const notes = { ...state.notes };
      if (text.trim()) notes[term] = text;
      else delete notes[term];
      commit({ notes, removed: state.removed.filter((item) => item !== term) });
    },
    [commit, state],
  );

  const remove = useCallback(
    (term: string) => {
      if (state.removed.includes(term)) return;
      commit({ notes: state.notes, removed: [...state.removed, term] });
    },
    [commit, state],
  );

  const restore = useCallback(() => {
    commit({ notes: state.notes, removed: [] });
  }, [commit, state]);

  return { ...state, setNote, remove, restore };
}
