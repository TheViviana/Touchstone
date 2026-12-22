import type { CSSProperties } from 'react';
import { useEffect, useRef, useState } from 'react';
import { textStats, type Backlink, type MarkdownDocument } from '@kernel';
import { MarkdownView } from '../markdown/MarkdownView';
import { Backlinks } from './Backlinks';
import { Outline } from './Outline';
import { useReadingPrefs } from './useReadingPrefs';

export interface ReadingPaneProps {
  title: string;
  doc: MarkdownDocument | null;
  backlinks: Backlink[];
  resolveAsset?: (path: string) => Promise<string | null>;
  onOpenWiki?: (target: string, heading: string | null) => void;
  onOpenTag?: (tag: string) => void;
  onOpenNote: (noteId: string) => void;
  onReady?: (element: HTMLElement | null) => void;
  focusHeading?: string | null;
  showOutline?: boolean;
}

export function ReadingPane({
  title,
  doc,
  backlinks,
  resolveAsset,
  onOpenWiki,
  onOpenTag,
  onOpenNote,
  onReady,
  focusHeading,
  showOutline = true,
}: ReadingPaneProps) {
  const scrollRef = useRef<HTMLElement | null>(null);
  const [activeId, setActiveId] = useState<string | undefined>(undefined);
  const [prefs, updatePrefs] = useReadingPrefs();
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useEffect(() => {
    readyRef.current?.(scrollRef.current);
    return () => readyRef.current?.(null);
  }, []);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const onScroll = () => {
      const headings = [...element.querySelectorAll<HTMLElement>('[data-heading-id]')];
      if (headings.length === 0) return;
      const threshold = element.getBoundingClientRect().top + 64;
      let current = headings[0]?.dataset.headingId;
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top <= threshold) {
          current = heading.dataset.headingId;
        }
      }
      setActiveId(current);
    };
    element.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => element.removeEventListener('scroll', onScroll);
  }, [doc]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !focusHeading) return;
    const heading = [...element.querySelectorAll<HTMLElement>('[data-heading-id]')].find(
      (item) => item.dataset.headingId === focusHeading,
    );
    heading?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    setActiveId(focusHeading);
  }, [focusHeading, doc]);

  const jump = (id: string) => {
    const element = scrollRef.current;
    if (!element) return;
    const heading = [...element.querySelectorAll<HTMLElement>('[data-heading-id]')].find(
      (item) => item.dataset.headingId === id,
    );
    heading?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    setActiveId(id);
  };

  const style = {
    '--reading-size': `${prefs.fontSize}px`,
    '--reading-max': prefs.wide ? '960px' : '680px',
    fontFamily: prefs.serif ? 'var(--font-serif)' : undefined,
  } as CSSProperties;

  const stats = doc ? textStats(doc.root) : null;

  return (
    <section className="preview" aria-label="阅读区" ref={scrollRef}>
      {doc && stats ? (
        <>
          <h2 className="preview-title">{title || '未命名笔记'}</h2>
          <div className="reading-meta">
            <span>{stats.chars} 字</span>
            <span>约 {stats.minutes} 分钟</span>
            <span>{doc.wikiLinks.length} 双链</span>
            <span>{doc.outline.length} 标题</span>
          </div>
          <div className="reading-tools" aria-label="阅读设置">
            <button
              type="button"
              className="button button--chip"
              aria-label="减小字号"
              onClick={() => updatePrefs({ fontSize: prefs.fontSize - 1 })}
            >
              A−
            </button>
            <button
              type="button"
              className="button button--chip"
              aria-label="增大字号"
              onClick={() => updatePrefs({ fontSize: prefs.fontSize + 1 })}
            >
              A+
            </button>
            <button
              type="button"
              className="button button--chip"
              aria-label="切换衬线字体"
              onClick={() => updatePrefs({ serif: !prefs.serif })}
            >
              {prefs.serif ? '衬线' : '黑体'}
            </button>
            <button
              type="button"
              className="button button--chip"
              aria-label="切换阅读宽度"
              onClick={() => updatePrefs({ wide: !prefs.wide })}
            >
              {prefs.wide ? '宽屏' : '标准'}
            </button>
          </div>
          {showOutline && <Outline items={doc.outline} activeId={activeId} onJump={jump} />}
          <div className="reading-body" style={style}>
            <MarkdownView
              document={doc}
              resolveAsset={resolveAsset}
              onOpenWiki={onOpenWiki}
              onOpenTag={onOpenTag}
            />
          </div>
          <Backlinks items={backlinks} onOpen={onOpenNote} />
        </>
      ) : (
        <p className="empty-hint">打开一篇笔记后在这里阅读渲染结果。</p>
      )}
    </section>
  );
}
