/**
 * 工具栏浮窗：锚定触发按钮的浮层，视觉与「最近任务」一致（圆角、描边、阴影、磨砂）。
 * 通过 Portal 挂到 document.body 并使用 fixed 定位，避免被工作区/编辑区的 overflow 与层叠上下文裁剪；
 * 层级取 --z-popover，高于抽屉与设置浮层。点击浮窗与触发按钮之外或按 Esc 收起；浮层本身不持有业务状态。
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';

const GAP = 6;
const VIEWPORT_MARGIN = 8;

export interface PopoverProps {
  open: boolean;
  onClose(): void;
  label: string;
  /** 触发按钮所在容器：点它不触发外部点击收起，避免与 toggle 互相打架。 */
  anchorRef: RefObject<HTMLElement | null>;
  align?: 'left' | 'right';
  className?: string;
  children: ReactNode;
}

interface Position {
  top: number;
  left: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

export function Popover({
  open,
  onClose,
  label,
  anchorRef,
  align = 'right',
  className,
  children,
}: PopoverProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<Position | null>(null);

  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel) return;
    const rect = anchor.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;

    const preferredLeft = align === 'right' ? rect.right - width : rect.left;
    const left = clamp(preferredLeft, VIEWPORT_MARGIN, viewportWidth - width - VIEWPORT_MARGIN);

    const below = rect.bottom + GAP;
    const above = rect.top - height - GAP;
    const fitsBelow = below + height <= viewportHeight - VIEWPORT_MARGIN;
    const fitsAbove = above >= VIEWPORT_MARGIN;
    let top = below;
    if (!fitsBelow) {
      top = fitsAbove
        ? above
        : clamp(below, VIEWPORT_MARGIN, viewportHeight - height - VIEWPORT_MARGIN);
    }

    setPosition((previous) =>
      previous && previous.top === top && previous.left === left ? previous : { top, left },
    );
  }, [align, anchorRef]);

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    updatePosition();
  }, [open, updatePosition]);

  // 窗口尺寸或任意滚动容器变化时重新对齐锚点；面板内容变高也会重新计算上下翻转。
  useEffect(() => {
    if (!open) return;
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => updatePosition());
      if (panelRef.current) observer.observe(panelRef.current);
      if (anchorRef.current) observer.observe(anchorRef.current);
    }
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      observer?.disconnect();
    };
  }, [open, updatePosition, anchorRef]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, anchorRef]);

  if (!open) return null;

  // 首次量测前先隐藏，避免在左上角闪一下；布局完成后显示在锚点下方或上方。
  const style: CSSProperties = {
    position: 'fixed',
    top: position?.top ?? 0,
    left: position?.left ?? 0,
    visibility: position ? 'visible' : 'hidden',
  };

  return createPortal(
    <div
      ref={panelRef}
      className={`popover popover--${align}${className ? ` ${className}` : ''}`}
      style={style}
      role="dialog"
      aria-label={label}
    >
      {children}
    </div>,
    document.body,
  );
}
