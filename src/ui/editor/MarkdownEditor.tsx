import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { translate } from '@kernel';
import { useEffect, useRef } from 'react';
import { useLocale, useT } from '../i18n/locale-context';
import type { WikiNote } from './completion';
import { setActiveEditorView } from './active-editor';
import { editorExtensions } from './extensions';

export interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
  /** 双链补全候选；传空数组时只保留手动输入。 */
  notes?: WikiNote[];
  /** 粘贴或拖入图片：写入附件并返回工作区相对路径；未注入时不接管粘贴。 */
  onAttachImage?: (file: File) => Promise<string | null>;
  /** 暴露 EditorView 给外层做滚动同步与选区定位。 */
  onViewReady?: (view: EditorView | null) => void;
  /** 编辑区滚动比例（0–1），用于分栏预览同步。 */
  onScrollRatio?: (ratio: number) => void;
  /** 是否显示行号；设置里关闭后通过 Compartment 原地重配，不重建编辑器。 */
  showLineNumbers?: boolean;
}

export function MarkdownEditor({
  value,
  onChange,
  onSave,
  notes = [],
  onAttachImage,
  onViewReady,
  onScrollRatio,
  showLineNumbers = true,
}: MarkdownEditorProps) {
  const locale = useLocale();
  const t = useT();
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const lineNumberCompartment = useRef(new Compartment());
  const lineNumbersRef = useRef(showLineNumbers);
  lineNumbersRef.current = showLineNumbers;
  const viewRef = useRef<EditorView | null>(null);
  const handlers = useRef({ onChange, onSave, onViewReady, onScrollRatio });
  handlers.current = { onChange, onSave, onViewReady, onScrollRatio };
  const notesRef = useRef(notes);
  notesRef.current = notes;
  const attachRef = useRef(onAttachImage);
  attachRef.current = onAttachImage;
  const initialValueRef = useRef(value);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const attach = attachRef.current
      ? (file: File) => attachRef.current?.(file) ?? Promise.resolve(null)
      : undefined;
    const state = EditorState.create({
      doc: initialValueRef.current,
      extensions: [
        lineNumberCompartment.current.of(lineNumbersRef.current ? lineNumbers() : []),
        history(),
        markdown(),
        keymap.of([
          {
            key: 'Mod-s',
            preventDefault: true,
            run: () => {
              handlers.current.onSave();
              return true;
            },
          },
          ...historyKeymap,
          ...defaultKeymap,
        ]),
        editorExtensions({ getNotes: () => notesRef.current, onAttachImage: attach }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) handlers.current.onChange(update.state.doc.toString());
        }),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({
          'aria-label': translate(localeRef.current, 'content.editor.ariaLabel'),
          spellcheck: 'false',
        }),
      ],
    });
    const view = new EditorView({ state, parent: host });
    viewRef.current = view;
    setActiveEditorView(view);
    handlers.current.onViewReady?.(view);

    const scroller = view.scrollDOM;
    const onScroll = () => {
      if (!scroller) return;
      const range = scroller.scrollHeight - scroller.clientHeight;
      handlers.current.onScrollRatio?.(range > 0 ? scroller.scrollTop / range : 0);
    };
    scroller?.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      scroller?.removeEventListener('scroll', onScroll);
      handlers.current.onViewReady?.(null);
      setActiveEditorView(null);
      view.destroy();
      viewRef.current = null;
    };
    // 编辑器只创建一次；外部值与回调通过 ref 同步，避免重建丢光标与撤销栈。
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === value) return;
    view.dispatch({ changes: { from: 0, to: current.length, insert: value } });
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: lineNumberCompartment.current.reconfigure(showLineNumbers ? lineNumbers() : []),
    });
  }, [showLineNumbers]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.contentDOM?.setAttribute('aria-label', t('content.editor.ariaLabel'));
  }, [locale, t]);

  return <div className="markdown-editor" data-testid="markdown-editor" ref={hostRef} />;
}

export default MarkdownEditor;
