import { useRef } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react';

/** 计算方向键 / Home / End 在循环分组中的目标下标；不关心的键返回 null。 */
export function nextRovingIndex(
  key: string,
  current: number,
  length: number,
  vertical = false,
): number | null {
  if (length <= 0) return null;
  if (key === 'ArrowRight' || (vertical && key === 'ArrowDown')) {
    return (current + 1) % length;
  }
  if (key === 'ArrowLeft' || (vertical && key === 'ArrowUp')) {
    return (current - 1 + length) % length;
  }
  if (key === 'Home') return 0;
  if (key === 'End') return length - 1;
  return null;
}

/** 为 .seg 一类按钮组提供方向键 / Home / End 切换与焦点跟随。 */
export function useRovingGroup<T extends HTMLElement>(
  selector: string,
  count: number,
  onSelect: (index: number) => void,
  vertical = false,
): {
  containerRef: RefObject<T | null>;
  onKeyDown: (event: ReactKeyboardEvent<T>) => void;
} {
  const containerRef = useRef<T | null>(null);
  function onKeyDown(event: ReactKeyboardEvent<T>): void {
    const buttons = Array.from(
      containerRef.current?.querySelectorAll<HTMLButtonElement>(selector) ?? [],
    );
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (current < 0) return;
    const target = nextRovingIndex(event.key, current, count, vertical);
    if (target === null) return;
    event.preventDefault();
    onSelect(target);
    requestAnimationFrame(() => {
      containerRef.current?.querySelectorAll<HTMLButtonElement>(selector)[target]?.focus();
    });
  }
  return { containerRef, onKeyDown };
}
