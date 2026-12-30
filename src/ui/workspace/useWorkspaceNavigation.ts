import { useCallback, useMemo } from 'react';
import { resolveWikiNote } from '@kernel';
import type { KnowledgeIndex, Note } from '@kernel';
import type { WorkspaceStore } from '@services';
import { useReturnStack } from './useReturnStack';

export interface WorkspaceNavigationInput {
  store: WorkspaceStore;
  notes: readonly Note[];
  knowledge: KnowledgeIndex;
  active: Note | null;
  activeId: string | null;
  setNotice(message: string): void;
}

/** WorkspaceView 的站内导航：返回栈、双链/结论证据回跳与复制双链。 */
export function useWorkspaceNavigation({
  store,
  notes,
  knowledge,
  active,
  activeId,
  setNotice,
}: WorkspaceNavigationInput) {
  const { previousId, navigate, goBack, openFresh, createNote } = useReturnStack(store, activeId);
  const openWiki = useCallback(
    (target: string) => {
      const note = resolveWikiNote(knowledge, target);
      if (!note) {
        setNotice(`未找到笔记「${target}」`);
        return;
      }
      void navigate(note.id);
    },
    [knowledge, navigate, setNotice],
  );
  const openNoteRef = useCallback(
    (ref: string): boolean => {
      const target = resolveWikiNote(knowledge, ref);
      if (!target) {
        setNotice(`未找到笔记「${ref}」`);
        return false;
      }
      void navigate(target.id);
      return true;
    },
    [knowledge, navigate, setNotice],
  );
  const previousNote = useMemo(
    () => (previousId ? notes.find((note) => note.id === previousId) : undefined),
    [previousId, notes],
  );
  const backTitle = previousId ? previousNote?.title || '未命名笔记' : null;
  const copyWikiLink = useCallback(async () => {
    if (!active) return;
    try {
      await navigator.clipboard?.writeText(`[[${active.title}]]`);
      setNotice('已复制双链');
    } catch {
      setNotice('复制失败');
    }
  }, [active, setNotice]);
  return {
    navigate,
    goBack,
    openFresh,
    createNote,
    openWiki,
    openNoteRef,
    backTitle,
    copyWikiLink,
  };
}
