import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import type { SettingsPage } from './settings-events';

interface DraftStore {
  read<T>(key: string): T | undefined;
  write<T>(key: string, value: T): void;
  setDirty(page: SettingsPage, dirty: boolean): void;
}

const EMPTY_DIRTY: ReadonlySet<SettingsPage> = new Set();
const DraftStoreContext = createContext<DraftStore | null>(null);
const DirtyPagesContext = createContext<ReadonlySet<SettingsPage>>(EMPTY_DIRTY);

/** 设置弹窗会话级草稿：离开详细页再返回或关闭弹窗后清空，避免切换页面丢失本地输入。 */
export function SettingsDraftProvider({ children }: { children: ReactNode }) {
  const storeRef = useRef(new Map<string, unknown>());
  const [dirtyPages, setDirtyPages] = useState<ReadonlySet<SettingsPage>>(EMPTY_DIRTY);
  const setDirty = useCallback((page: SettingsPage, dirty: boolean) => {
    setDirtyPages((previous) => {
      if (previous.has(page) === dirty) return previous;
      const next = new Set(previous);
      if (dirty) next.add(page);
      else next.delete(page);
      return next;
    });
  }, []);
  const store = useMemo<DraftStore>(
    () => ({
      read: <T,>(key: string) => storeRef.current.get(key) as T | undefined,
      write: <T,>(key: string, value: T) => {
        storeRef.current.set(key, value);
      },
      setDirty,
    }),
    [setDirty],
  );
  return (
    <DraftStoreContext.Provider value={store}>
      <DirtyPagesContext.Provider value={dirtyPages}>{children}</DirtyPagesContext.Provider>
    </DraftStoreContext.Provider>
  );
}

export function useSettingsDirtyPages(): ReadonlySet<SettingsPage> {
  return useContext(DirtyPagesContext);
}

/** 面板上报未保存状态；不因卸载清除，草稿仍在会话内保留。 */
export function useSettingsDirty(page: SettingsPage, dirty: boolean): void {
  const setDirty = useContext(DraftStoreContext)?.setDirty;
  useEffect(() => {
    setDirty?.(page, dirty);
  }, [setDirty, page, dirty]);
}

/** 与 useState 同接口的会话级草稿状态：卸载后重新挂载可恢复，保存/重置时写回最新值。 */
export function useDraftState<T>(key: string, initial: () => T): [T, Dispatch<SetStateAction<T>>] {
  const store = useContext(DraftStoreContext);
  const [state, setState] = useState<T>(() => {
    const saved = store?.read<T>(key);
    return saved !== undefined ? saved : initial();
  });
  const update = useCallback<Dispatch<SetStateAction<T>>>(
    (action) => {
      setState((previous) => {
        const next = typeof action === 'function' ? (action as (value: T) => T)(previous) : action;
        store?.write(key, next);
        return next;
      });
    },
    [store, key],
  );
  return [state, update];
}
