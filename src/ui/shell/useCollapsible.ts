import { useCallback, useEffect, useState } from 'react';
import { readPref, writePref } from '../settings/prefs';

export interface CollapsiblePanel {
  collapsed: boolean;
  toggle: () => void;
}

function initialCollapsed(storageKey: string): boolean {
  // 隐私模式下读不到偏好时默认展开。
  return readPref(storageKey) === 'collapsed';
}

/** 侧栏折叠状态：两个布尔值即可，写本地偏好让刷新后保持（ADR 0016）。 */
export function useCollapsible(storageKey: string): CollapsiblePanel {
  const [collapsed, setCollapsed] = useState(() => initialCollapsed(storageKey));

  useEffect(() => {
    // 无法持久化时仍应用本次折叠。
    writePref(storageKey, collapsed ? 'collapsed' : 'expanded');
  }, [storageKey, collapsed]);

  const toggle = useCallback(() => setCollapsed((value) => !value), []);

  return { collapsed, toggle };
}
