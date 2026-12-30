/**
 * 正文舞台：阅读 / 分栏 / 编辑三种视图的正文与点阵大纲。
 *
 * 与壳层解耦：翻译译文、大纲条目由外层传入；本组件只负责正文渲染、
 * 编辑模式的大纲定位，以及点阵在两种模式下的宿主引用。
 */
import { EditorView } from '@codemirror/view';
import type { ArticleOutlineItem, MarkdownDocument } from '@kernel';
import { lazy, Suspense, useCallback, useRef } from 'react';
import type { RefObject } from 'react';
import { useT } from '../i18n/locale-context';
import { MarkdownView, type MarkdownTranslation } from '../markdown/MarkdownView';
import { useEditorPreferences } from '../settings/preferences';
import { ArticleOutline } from './ArticleOutline';

const MarkdownEditor = lazy(() => import('../editor/MarkdownEditor'));

export type ViewMode = 'edit' | 'split' | 'read';

/** 编辑模式大纲跳转（纯函数，便于单测）：把源码行滚到视口顶部并聚焦。 */
export function jumpEditorToLine(view: EditorView, line: number): void {
  const clamped = Math.min(Math.max(1, line), view.state.doc.lines);
  const from = view.state.doc.line(clamped).from;
  view.dispatch({
    selection: { anchor: from },
    effects: EditorView.scrollIntoView(from, { y: 'start' }),
  });
  view.focus();
}

/** 编辑模式滚动高亮：源码行 → 屏幕 y（CodeMirror 文档坐标）。 */
export function editorLineTop(view: EditorView, line: number): number {
  const clamped = Math.min(Math.max(1, line), view.state.doc.lines);
  return view.documentTop + view.lineBlockAt(view.state.doc.line(clamped).from).top;
}

interface ArticleNote {
  id: string;
  title: string;
}

export interface ArticleStageProps {
  readonly viewMode: ViewMode;
  readonly body: string;
  readonly doc: MarkdownDocument | null;
  readonly translation: MarkdownTranslation | null;
  readonly outlineItems: readonly ArticleOutlineItem[];
  readonly showOutline: boolean;
  readonly splitScrollRef: RefObject<HTMLDivElement | null>;
  readonly resolveAsset?: (path: string) => Promise<string | null>;
  readonly onOpenWiki: (target: string, heading: string | null) => void;
  readonly onOpenTag: (tag: string) => void;
  /** 外链交给系统默认浏览器打开；未注入时保留原生锚点。 */
  readonly onOpenExternal?: (url: string) => void;
  readonly notes: ArticleNote[];
  readonly onBodyChange: (value: string) => void;
  readonly onSave: () => void;
  readonly onAttachImage?: (file: File) => Promise<string | null>;
  readonly onScrollRatio: (ratio: number) => void;
}

export function ArticleStage({
  viewMode,
  body,
  doc,
  translation,
  outlineItems,
  showOutline,
  splitScrollRef,
  resolveAsset,
  onOpenWiki,
  onOpenTag,
  onOpenExternal,
  notes,
  onBodyChange,
  onSave,
  onAttachImage,
  onScrollRatio,
}: ArticleStageProps) {
  const t = useT();
  const editorPrefs = useEditorPreferences();
  const readScrollRef = useRef<HTMLDivElement | null>(null);
  const editorPaneRef = useRef<HTMLDivElement | null>(null);
  const editorViewRef = useRef<EditorView | null>(null);

  const handleViewReady = useCallback((view: EditorView | null) => {
    editorViewRef.current = view;
  }, []);

  const jumpToOutlineLine = useCallback((line: number): void => {
    const view = editorViewRef.current;
    if (view) jumpEditorToLine(view, line);
  }, []);

  const outlineLineTop = useCallback((line: number): number | null => {
    const view = editorViewRef.current;
    return view ? editorLineTop(view, line) : null;
  }, []);

  if (viewMode === 'read') {
    if (!doc) return null;
    return (
      <div className="read-main" aria-label={t('content.reading.viewAria')}>
        <div className="article-frame">
          <div className="article-scroll" ref={readScrollRef}>
            <MarkdownView
              source={body}
              document={doc}
              resolveAsset={resolveAsset}
              onOpenWiki={onOpenWiki}
              onOpenTag={onOpenTag}
              onOpenExternal={onOpenExternal}
              translation={translation}
            />
          </div>
          {showOutline && (
            <ArticleOutline items={outlineItems} mode="read" hostRef={readScrollRef} />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`work-area${viewMode === 'split' ? ' work-area--split' : ''}`}>
      <div className="editor-pane" ref={editorPaneRef}>
        <Suspense fallback={<p className="empty-hint">{t('content.reading.loadingEditor')}</p>}>
          <MarkdownEditor
            value={body}
            onChange={onBodyChange}
            onSave={onSave}
            notes={notes}
            onAttachImage={onAttachImage}
            onViewReady={handleViewReady}
            onScrollRatio={onScrollRatio}
            showLineNumbers={editorPrefs.showLineNumbers}
          />
        </Suspense>
        {showOutline && (
          <ArticleOutline
            items={outlineItems}
            mode="edit"
            hostRef={editorPaneRef}
            onJumpToLine={jumpToOutlineLine}
            getLineTop={outlineLineTop}
          />
        )}
      </div>
      {viewMode === 'split' && doc && (
        <div className="split-preview" aria-label={t('content.reading.splitPreview')}>
          <div className="article-frame">
            <div className="article-scroll" ref={splitScrollRef}>
              <MarkdownView
                source={body}
                document={doc}
                resolveAsset={resolveAsset}
                onOpenWiki={onOpenWiki}
                onOpenTag={onOpenTag}
                onOpenExternal={onOpenExternal}
                translation={translation}
              />
            </div>
            {showOutline && (
              <ArticleOutline items={outlineItems} mode="read" hostRef={splitScrollRef} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
