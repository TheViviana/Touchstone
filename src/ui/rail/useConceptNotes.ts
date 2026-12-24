/**
 * 主要概念的手动管理：按笔记 id 分键，不改 Markdown 文件。
 *
 * 概念不再从正文自动提取，全部由用户手动添加；解释与概念列表都持久化在 localStorage。
 */
import { useCallback, useEffect, useState } from 'react';

const CONCEPT_STORAGE_PREFIX = 'touchstone.concepts.v2.';
const LEGACY_STORAGE_PREFIX = 'touchstone.concepts.v1.';
const MAX_TERMS = 100;
const MAX_TERM_LENGTH = 80;

export interface ConceptNotesState {
  terms: string[];
  notes: Record<string, string>;
}

/** 只需要读写两项，便于单测注入内存实现。 */
export type ConceptStorage = Pick<Storage, 'getItem' | 'setItem'>;
type Reader = Pick<ConceptStorage, 'getItem'>;
type Writer = Pick<ConceptStorage, 'setItem'>;

function conceptStorageKey(noteId: string): string {
  return `${CONCEPT_STORAGE_PREFIX}${noteId}`;
}

function emptyState(): ConceptNotesState {
  return { terms: [], notes: {} };
}

function normalizeTerms(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const terms: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const term = item.trim().slice(0, MAX_TERM_LENGTH);
    if (term !== '' && !terms.includes(term)) terms.push(term);
    if (terms.length >= MAX_TERMS) break;
  }
  return terms;
}

export function readConceptNotes(storage: Reader, noteId: string): ConceptNotesState {
  try {
    const raw = storage.getItem(conceptStorageKey(noteId));
    if (!raw) {
      // 旧版本只存了手写解释；把有解释的词迁移成手动概念，不再恢复自动提取项。
      const legacyRaw = storage.getItem(`${LEGACY_STORAGE_PREFIX}${noteId}`);
      if (!legacyRaw) return emptyState();
      const legacy: unknown = JSON.parse(legacyRaw);
      if (!legacy || typeof legacy !== 'object') return emptyState();
      const record = legacy as { notes?: unknown };
      const notes: Record<string, string> = {};
      if (record.notes && typeof record.notes === 'object') {
        for (const [term, text] of Object.entries(record.notes as Record<string, unknown>)) {
          if (typeof text === 'string' && text.trim()) notes[term] = text;
        }
      }
      return { terms: normalizeTerms(Object.keys(notes)), notes };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return emptyState();
    const record = parsed as { terms?: unknown; notes?: unknown };
    const notes: Record<string, string> = {};
    if (record.notes && typeof record.notes === 'object') {
      for (const [term, text] of Object.entries(record.notes as Record<string, unknown>)) {
        if (typeof text === 'string' && text.trim()) notes[term] = text;
      }
    }
    return { terms: normalizeTerms(record.terms), notes };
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
  add(term: string): void;
  remove(term: string): void;
  setNote(term: string, text: string): void;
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

  const add = useCallback(
    (raw: string) => {
      const term = raw.trim().slice(0, MAX_TERM_LENGTH);
      if (term === '' || state.terms.includes(term) || state.terms.length >= MAX_TERMS) return;
      commit({ notes: state.notes, terms: [...state.terms, term] });
    },
    [commit, state],
  );

  const remove = useCallback(
    (term: string) => {
      if (!state.terms.includes(term)) return;
      const notes = { ...state.notes };
      delete notes[term];
      commit({ notes, terms: state.terms.filter((item) => item !== term) });
    },
    [commit, state],
  );

  const setNote = useCallback(
    (term: string, text: string) => {
      const notes = { ...state.notes };
      if (text.trim()) notes[term] = text;
      else delete notes[term];
      commit({ notes, terms: state.terms });
    },
    [commit, state],
  );

  return { ...state, add, remove, setNote };
}
