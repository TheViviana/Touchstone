import { expect, test, vi } from 'vitest';
import type { EditorView } from '@codemirror/view';
import { continueListCommand, linkCommand, wrapCommand } from './commands';

function fakeView(value: string, from: number, to: number, lineEnd = value.length) {
  const dispatch = vi.fn();
  const view = {
    state: {
      selection: { main: { from, to, empty: from === to } },
      doc: {
        toString: () => value,
        lineAt: () => ({ text: value, to: lineEnd }),
      },
      replaceSelection: (insert: string) => ({ changes: { insert } }),
    },
    dispatch,
  };
  return { view: view as unknown as EditorView, dispatch };
}

test('加粗命令包住选区并把光标放在标记内', () => {
  const { view, dispatch } = fakeView('abcd', 1, 3);
  expect(wrapCommand('**')(view)).toBe(true);
  expect(dispatch).toHaveBeenCalledWith({
    changes: { from: 1, to: 3, insert: '**bc**' },
    selection: { anchor: 3, head: 5 },
  });
});

test('链接命令插入 Markdown 链接并选中 url', () => {
  const { view, dispatch } = fakeView('abcd', 1, 3);
  expect(linkCommand(view)).toBe(true);
  expect(dispatch).toHaveBeenCalledWith({
    changes: { from: 1, to: 3, insert: '[bc](url)' },
    selection: { anchor: 6, head: 9 },
  });
});

test('列表末尾回车自动续写下一项', () => {
  const value = '1. 第一步';
  const { view, dispatch } = fakeView(value, value.length, value.length, value.length);
  expect(continueListCommand(view)).toBe(true);
  expect(dispatch).toHaveBeenCalledWith({
    changes: { from: value.length, to: value.length, insert: '\n2. ' },
    selection: { anchor: value.length + 4 },
  });
});

test('普通段落回车交给默认行为', () => {
  const { view, dispatch } = fakeView('普通段落', 4, 4, 4);
  expect(continueListCommand(view)).toBe(false);
  expect(dispatch).not.toHaveBeenCalled();
});

test('选区非空时回车不续写列表', () => {
  const value = '1. 第一步';
  const { view, dispatch } = fakeView(value, 0, 3, value.length);
  expect(continueListCommand(view)).toBe(false);
  expect(dispatch).not.toHaveBeenCalled();
});

test('光标不在行尾时回车不续写列表', () => {
  const value = '1. 第一步';
  const { view, dispatch } = fakeView(value, 2, 2, value.length);
  expect(continueListCommand(view)).toBe(false);
  expect(dispatch).not.toHaveBeenCalled();
});
