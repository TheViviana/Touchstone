/**
 * 文章点阵大纲（与 Ember2 同款）：正文右侧一条 1/3 高度的点阵。
 *
 * - 默认隐藏；指针进入右侧窄热区才淡入，离开即淡出；
 * - 每个点对应一个标题，标题多时点阵在容器内上下滚动；
 * - 越靠上越淡、越靠下越清晰；当前章节为空心圆环；
 * - 悬停/聚焦某个点，左侧浮出「二级标题 / 标题文本」式标签；
 * - 点击跳转，滚动时点阵自动把当前章节滚到可见范围。
 *
 * 条目来自 kernel 的 `parseArticleOutline`（编辑/阅读共用源文本解析）：
 * 阅读态读渲染后的标题节点，编辑态用 CodeMirror 文档坐标。
 */
import type { CSSProperties, RefObject, WheelEvent as ReactWheelEvent } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ArticleOutlineItem } from '@kernel';
import { useT } from '../i18n/locale-context';

type OutlineSurface = 'edit' | 'read';

const SCROLLER_SELECTOR = '.cm-scroller';
/** 阅读线：标题顶部越过滚动容器顶部 32px 即视为当前章节。 */
const READING_LINE_OFFSET = 32;
const LEVEL_KEYS = [
  'content.outline.level1',
  'content.outline.level2',
  'content.outline.level3',
  'content.outline.level4',
  'content.outline.level5',
  'content.outline.level6',
] as const;

export interface ArticleOutlineProps {
  readonly items: readonly ArticleOutlineItem[];
  readonly mode: OutlineSurface;
  /** 滚动容器：阅读态是正文滚动区，编辑态是包含 `.cm-scroller` 的编辑区。 */
  readonly hostRef: RefObject<HTMLElement | null>;
  /** 编辑模式跳转：定位到 1 基源码行。 */
  readonly onJumpToLine?: (line: number) => void;
  /** 编辑模式：源码行 → 屏幕 y（CodeMirror 文档坐标）。 */
  readonly getLineTop?: (line: number) => number | null;
}

/** 渲染后的顶层标题：`.markdown-view` 的直接子元素（测试宿主没有 article 时退回宿主自身）。
 *  与 `parseArticleOutline` 的口径一致——列表项、引用、表格内部嵌套的标题不进大纲。 */
function liveHeadings(host: HTMLElement): readonly HTMLElement[] {
  const root = host.classList.contains('markdown-view')
    ? host
    : (host.querySelector<HTMLElement>('.markdown-view') ?? host);
  return Array.from(root.children).filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement &&
      child.hasAttribute('data-heading-id') &&
      (child.textContent ?? '').trim() !== '',
  );
}

function scrollElementFor(host: HTMLElement, mode: OutlineSurface): HTMLElement | null {
  return mode === 'read' ? host : host.querySelector<HTMLElement>(SCROLLER_SELECTOR);
}

function levelLabel(depth: number, t: ReturnType<typeof useT>): string {
  const key = LEVEL_KEYS[Math.min(Math.max(depth, 1), 6) - 1];
  return key ? t(key) : t('content.outline.levelFallback');
}

export function ArticleOutline({
  items,
  mode,
  hostRef,
  onJumpToLine,
  getLineTop,
}: ArticleOutlineProps) {
  const t = useT();
  const [visible, setVisible] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [tipTop, setTipTop] = useState(0);
  const zoneRef = useRef<HTMLDivElement | null>(null);
  const dotListRef = useRef<HTMLDivElement | null>(null);
  const dotRefs = useRef(new Map<string, HTMLButtonElement>());

  const active = items.length > 0;

  // 滚动高亮：最后一个越过阅读线的标题即当前章节。
  useEffect(() => {
    if (!active) {
      setActiveId(null);
      setVisible(false);
      setHoveredId(null);
      return;
    }
    const host = hostRef.current;
    if (host === null) return;
    // 编辑模式缺少行坐标来源时无法跟踪滚动：保留点击高亮，不做自动清除。
    if (mode !== 'read' && getLineTop === undefined) return;

    let disposed = false;
    let frame = 0;
    let bound: HTMLElement | null = null;

    const schedule = (): void => {
      if (disposed || frame !== 0) return;
      frame = window.requestAnimationFrame(update);
    };

    const ensureScrollBinding = (): HTMLElement | null => {
      const next = scrollElementFor(host, mode);
      if (next === bound) return bound;
      bound?.removeEventListener('scroll', schedule);
      bound = next;
      bound?.addEventListener('scroll', schedule, { passive: true });
      return bound;
    };

    const update = (): void => {
      frame = 0;
      if (disposed) return;
      const scroll = ensureScrollBinding();
      // 内容不足一屏时滚动位置恒定，「当前章节」无从判定。此时点击是唯一意图来源，
      // 必须保留点击给出的高亮；否则下一次重算会立刻把 active 覆盖回空值。
      if (mode === 'read' && scroll !== null && scroll.scrollHeight - scroll.clientHeight <= 1) {
        return;
      }
      const anchorTop =
        scroll === null ? 0 : scroll.getBoundingClientRect().top + READING_LINE_OFFSET;
      let next: string | null = null;
      if (mode === 'read') {
        liveHeadings(host).forEach((heading, index) => {
          const item = items[index];
          if (item !== undefined && heading.getBoundingClientRect().top <= anchorTop) {
            next = item.id;
          }
        });
      } else {
        for (const item of items) {
          const top = getLineTop?.(item.line) ?? null;
          if (top !== null && top <= anchorTop) next = item.id;
        }
      }
      setActiveId((previous) => (previous === next ? previous : next));
    };

    schedule();
    // 阅读预览按需渲染：内容插入后由 MutationObserver 触发一次重算。
    const observer = new MutationObserver(schedule);
    observer.observe(host, { childList: true, subtree: true, characterData: true });
    const retry = window.setTimeout(schedule, 160);
    window.addEventListener('resize', schedule);

    return () => {
      disposed = true;
      observer.disconnect();
      window.clearTimeout(retry);
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      bound?.removeEventListener('scroll', schedule);
      bound = null;
    };
  }, [active, hostRef, items, mode, getLineTop]);

  // 标题多时点阵内部滚动：当前章节变化后把它滚到可见范围。
  useEffect(() => {
    if (activeId === null) return;
    const list = dotListRef.current;
    const dot = dotRefs.current.get(activeId);
    if (list === null || dot === undefined) return;
    const top = dot.offsetTop;
    const bottom = top + dot.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) {
      list.scrollTop = bottom - list.clientHeight;
    }
  }, [activeId]);

  const jump = useCallback(
    (item: ArticleOutlineItem): void => {
      setActiveId(item.id);
      if (mode !== 'read') {
        onJumpToLine?.(item.line);
        return;
      }
      const host = hostRef.current;
      if (host === null) return;
      const index = items.findIndex((entry) => entry.id === item.id);
      if (index < 0) return;
      liveHeadings(host)[index]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [hostRef, items, mode, onJumpToLine],
  );

  // 热区只有 16px 宽，指针停在上面会挡住原生滚轮；手动向前滚动正文。
  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>): void => {
    const host = hostRef.current;
    if (host === null) return;
    const scroll = scrollElementFor(host, mode);
    if (scroll === null) return;
    scroll.scrollTop += event.deltaY;
  };

  // 点阵自己可滚动时，滚轮只滚点阵，不滚正文。
  const handleDotListWheel = (event: ReactWheelEvent<HTMLDivElement>): void => {
    const list = event.currentTarget;
    if (list.scrollHeight <= list.clientHeight) return;
    event.stopPropagation();
  };

  const showTip = (id: string, target: HTMLElement): void => {
    const zone = zoneRef.current;
    if (zone === null) return;
    const zoneRect = zone.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    setHoveredId(id);
    setTipTop(targetRect.top - zoneRect.top + targetRect.height / 2);
  };

  if (!active) return null;

  const hoveredItem =
    hoveredId === null ? null : (items.find((item) => item.id === hoveredId) ?? null);

  return (
    <div
      ref={zoneRef}
      className="outline-zone"
      onPointerEnter={() => setVisible(true)}
      onPointerLeave={() => {
        setVisible(false);
        setHoveredId(null);
      }}
      onWheel={handleWheel}
    >
      <nav
        className="outline-rail"
        data-visible={visible ? 'true' : 'false'}
        aria-label={t('content.outline.label')}
      >
        <div
          ref={dotListRef}
          className="outline-dot-list"
          onScroll={() => setHoveredId(null)}
          onWheel={handleDotListWheel}
        >
          {items.map((item, index) => {
            const clarity = items.length <= 1 ? 1 : 0.3 + 0.7 * (index / (items.length - 1));
            const activeDot = activeId === item.id;
            const hovered = hoveredId === item.id;
            const level = levelLabel(item.depth, t);
            const coreStyle = { '--dot-clarity': String(clarity) } as CSSProperties;
            return (
              <button
                key={item.id}
                type="button"
                ref={(element) => {
                  if (element === null) dotRefs.current.delete(item.id);
                  else dotRefs.current.set(item.id, element);
                }}
                className="outline-dot"
                data-active={activeDot ? 'true' : 'false'}
                data-hovered={hovered ? 'true' : 'false'}
                aria-label={t('content.outline.dotLabel', { level, text: item.text })}
                aria-current={activeDot ? 'location' : undefined}
                onPointerEnter={(event) => showTip(item.id, event.currentTarget)}
                onPointerLeave={() =>
                  setHoveredId((previous) => (previous === item.id ? null : previous))
                }
                onFocus={(event) => showTip(item.id, event.currentTarget)}
                onBlur={() => setHoveredId((previous) => (previous === item.id ? null : previous))}
                onClick={() => jump(item)}
              >
                <span className="outline-dot__core" style={coreStyle} />
              </button>
            );
          })}
        </div>
      </nav>
      {hoveredItem !== null ? (
        <span className="outline-tip" style={{ top: `${tipTop}px` }} aria-hidden="true">
          <span className="outline-tip__level">{levelLabel(hoveredItem.depth, t)}</span>
          <span className="outline-tip__text">{hoveredItem.text}</span>
        </span>
      ) : null}
    </div>
  );
}
