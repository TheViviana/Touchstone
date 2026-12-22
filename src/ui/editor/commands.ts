import type { EditorView, KeyBinding } from '@codemirror/view';
import { insertLink, nextListPrefix, toggleWrap, type TextEdit } from './format';

function apply(view: EditorView, edit: TextEdit): void {
  view.dispatch({
    changes: { from: edit.from, to: edit.to, insert: edit.insert },
    selection: { anchor: edit.anchor, head: edit.head },
  });
}

export function wrapCommand(marker: string) {
  return (view: EditorView): boolean => {
    const main = view.state.selection.main;
    apply(view, toggleWrap(view.state.doc.toString(), main.from, main.to, marker));
    return true;
  };
}

export function linkCommand(view: EditorView): boolean {
  const main = view.state.selection.main;
  apply(view, insertLink(view.state.doc.toString(), main.from, main.to));
  return true;
}

/** 在列表/引用末尾回车时自动续写；普通段落返回 false 交回默认回车。 */
export function continueListCommand(view: EditorView): boolean {
  const main = view.state.selection.main;
  if (!main.empty) return false;
  const line = view.state.doc.lineAt(main.from);
  if (main.from !== line.to) return false;
  const prefix = nextListPrefix(line.text);
  if (prefix === null) return false;
  const insert = `\n${prefix}`;
  view.dispatch({
    changes: { from: main.from, to: main.from, insert },
    selection: { anchor: main.from + insert.length },
  });
  return true;
}

export const formatKeymap: KeyBinding[] = [
  { key: 'Mod-b', run: wrapCommand('**'), preventDefault: true },
  { key: 'Mod-i', run: wrapCommand('*'), preventDefault: true },
  { key: 'Mod-e', run: wrapCommand('`'), preventDefault: true },
  { key: 'Mod-Shift-x', run: wrapCommand('~~'), preventDefault: true },
  { key: 'Mod-Shift-h', run: wrapCommand('=='), preventDefault: true },
  { key: 'Mod-Shift-k', run: linkCommand, preventDefault: true },
  { key: 'Enter', run: continueListCommand },
];
