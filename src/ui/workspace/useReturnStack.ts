import { useCallback, useEffect, useRef, useState } from 'react';
import type { WorkspaceStore } from '@services';

export interface ReturnStack {
  /** 栈顶是「上一站」，用于展示返回按钮文案。 */
  previousId: string | null;
  /** 站内跳转：指向栈顶那篇就原路退回，否则把当前笔记压栈。 */
  navigate(id: string): Promise<void>;
  goBack(): void;
  /** 从列表打开：清空返回栈。 */
  openFresh(id: string): void;
  /** 新建笔记：同样清空返回栈，避免新建后「返回」到无关位置。 */
  createNote(): void;
}

/**
 * 阅读区返回栈：站内跳转统一走这里，界面只消费结果。
 * 用 ref 保存最新栈与笔记 id，避免每次导航都重建回调。
 */
export function useReturnStack(store: WorkspaceStore, activeId: string | null): ReturnStack {
  const [returnStack, setReturnStack] = useState<string[]>([]);
  const stackRef = useRef<string[]>(returnStack);
  stackRef.current = returnStack;
  const activeIdRef = useRef<string | null>(activeId);
  activeIdRef.current = activeId;

  const navigate = useCallback(
    (id: string): Promise<void> => {
      const current = activeIdRef.current;
      if (!current || id === current) return Promise.resolve();
      const stack = stackRef.current;
      const next = stack[stack.length - 1] === id ? stack.slice(0, -1) : [...stack, current];
      setReturnStack(next);
      return store.open(id);
    },
    [store],
  );

  const goBack = useCallback(() => {
    const stack = stackRef.current;
    const previous = stack[stack.length - 1];
    if (!previous) return;
    setReturnStack(stack.slice(0, -1));
    void store.open(previous);
  }, [store]);

  const openFresh = useCallback(
    (id: string) => {
      setReturnStack([]);
      void store.open(id);
    },
    [store],
  );

  const createNote = useCallback(() => {
    setReturnStack([]);
    void store.create();
  }, [store]);

  useEffect(() => {
    if (!activeId) setReturnStack([]);
  }, [activeId]);

  return {
    previousId: returnStack[returnStack.length - 1] ?? null,
    navigate,
    goBack,
    openFresh,
    createNote,
  };
}
