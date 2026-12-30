import { useCallback, useEffect, useRef, useState } from 'react';
import type { WorkspaceStore } from '@services';
import { useT } from '../i18n/locale-context';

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
  const t = useT();
  const [returnStack, setReturnStack] = useState<string[]>([]);
  const stackRef = useRef<string[]>(returnStack);
  stackRef.current = returnStack;
  const activeIdRef = useRef<string | null>(activeId);
  activeIdRef.current = activeId;

  const navigate = useCallback(
    async (id: string): Promise<void> => {
      const current = activeIdRef.current;
      if (!current || id === current) return;
      const stack = stackRef.current;
      const next = stack[stack.length - 1] === id ? stack.slice(0, -1) : [...stack, current];
      await store.open(id);
      // 打开失败（笔记不存在或被保存冲突阻断）时 active 不会切到目标，此时不压栈。
      if (store.getSnapshot().active?.id !== id) return;
      setReturnStack(next);
    },
    [store],
  );

  const goBack = useCallback(() => {
    const stack = stackRef.current;
    const previous = stack[stack.length - 1];
    if (!previous) return;
    // 返回失败（例如当前篇还有未保存修改且保存失败）时保留返回栈，避免丢失回到上一站的机会。
    void Promise.resolve(store.open(previous)).then(() => {
      if (store.getSnapshot().active?.id === previous) {
        setReturnStack(stack.slice(0, -1));
      }
    });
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
    void store.create({ title: t('workspace.untitledNote') });
  }, [store, t]);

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
