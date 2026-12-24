/** 当前挂载的 Markdown 编辑器视图：供工具栏「生成配图」「朗读选中」读取选区并在光标处插入。 */
import type { EditorView } from '@codemirror/view';

let activeView: EditorView | null = null;

export function setActiveEditorView(view: EditorView | null): void {
  if (view === null) {
    activeView = null;
    return;
  }
  activeView = view;
}

export function getActiveEditorView(): EditorView | null {
  return activeView;
}

/** 取编辑器中当前选中的文本；无编辑器时回退到页面选区（阅读视图）。 */
export function selectedTextForSpeech(): string {
  const view = activeView;
  if (view) {
    const { from, to } = view.state.selection.main;
    if (to > from) return view.state.sliceDoc(from, to).trim();
    return '';
  }
  return (globalThis.getSelection?.()?.toString() ?? '').trim();
}

/** 在光标处插入 Markdown；没有编辑器时返回 false，由调用方决定追加到文末。 */
export function insertMarkdownAtCursor(markdown: string): boolean {
  const view = activeView;
  if (!view) return false;
  view.dispatch(view.state.replaceSelection(markdown));
  view.focus();
  return true;
}
