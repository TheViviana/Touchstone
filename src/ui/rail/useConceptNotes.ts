/**
 * 主要概念的手动管理：按笔记 id 读写工作区的 `concepts/<note-id>.json`（ADR 0048）。
 *
 * 概念不再从正文自动提取，全部由用户手动添加；解释与概念列表由组合根注入的
 * `ConceptNotesService` 落盘，未注入时退化为内存态（组件测试与浏览器预览）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { CONCEPT_TERM_LENGTH, CONCEPT_TERMS_LIMIT, type ConceptNotesState } from '@kernel';
import type { ConceptNotesService } from '@services';

export interface ConceptNotesApi extends ConceptNotesState {
  add(term: string): void;
  remove(term: string): void;
  setNote(term: string, text: string): void;
}

function emptyState(): ConceptNotesState {
  return { terms: [], notes: {} };
}

export function useConceptNotes(
  noteId: string,
  service?: ConceptNotesService | null,
): ConceptNotesApi {
  const [state, setState] = useState<ConceptNotesState>(emptyState);
  // 载入是异步的：载入期间用户已经改过，就不要再被旧快照覆盖。
  const editVersion = useRef(0);

  useEffect(() => {
    editVersion.current = 0;
    setState(emptyState());
    if (!service) return;
    let cancelled = false;
    void service
      .load(noteId)
      .then((loaded) => {
        if (cancelled || editVersion.current !== 0) return;
        setState(loaded);
      })
      .catch(() => {
        if (!cancelled) setState(emptyState());
      });
    return () => {
      cancelled = true;
    };
  }, [noteId, service]);

  const commit = useCallback(
    (next: ConceptNotesState) => {
      editVersion.current += 1;
      setState(next);
      if (!service) return;
      void service.save(noteId, next).catch(() => undefined);
    },
    [noteId, service],
  );

  const add = useCallback(
    (raw: string) => {
      const term = raw.trim().slice(0, CONCEPT_TERM_LENGTH);
      if (term === '' || state.terms.includes(term) || state.terms.length >= CONCEPT_TERMS_LIMIT) {
        return;
      }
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
