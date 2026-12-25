import { useEffect, useRef } from 'react';
import type { WorkspaceStore } from '@services';

export interface PaletteShortcut {
  toggle(): void;
}

/**
 * 工作台全局快捷键：⌘/Ctrl+S 保存当前笔记，⌘/Ctrl+K 开关命令面板。
 * 命令面板由应用壳持有，这里只调用它的 toggle，不复制开关状态。
 */
export function useWorkspaceShortcuts(store: WorkspaceStore, palette: PaletteShortcut): void {
  const paletteRef = useRef(palette);
  paletteRef.current = palette;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const modifier = event.metaKey || event.ctrlKey;
      if (modifier && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void store.save();
        return;
      }
      if (modifier && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        paletteRef.current.toggle();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [store]);
}
