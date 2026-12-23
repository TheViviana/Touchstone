import { useCallback, useEffect, useState } from 'react';

export interface CollapsiblePanel {
  collapsed: boolean;
  toggle: () => void;
}

function initialCollapsed(storageKey: string): boolean {
  try {
    return window.localStorage.getItem(storageKey) === 'collapsed';
  } catch {
    // 隐私模式下读不到偏好时默认展开。
    return false;
  }
}

/** 侧栏折叠状态：两个布尔值即可，写 localStorage 让刷新后保持（ADR 0016）。 */
export function useCollapsible(storageKey: string): CollapsiblePanel {
  const [collapsed, setCollapsed] = useState(() => initialCollapsed(storageKey));

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, collapsed ? 'collapsed' : 'expanded');
    } catch {
      // 无法持久化时仍应用本次折叠。
    }
  }, [storageKey, collapsed]);

  const toggle = useCallback(() => setCollapsed((value) => !value), []);

  return { collapsed, toggle };
}
