import { afterEach, expect, test, vi } from 'vitest';
import {
  getActiveEditorView,
  insertMarkdownAtCursor,
  selectedTextForSpeech,
  setActiveEditorView,
} from './active-editor';

function fakeView(selection: { from: number; to: number }, doc = '你好世界') {
  const dispatch = vi.fn();
  const focus = vi.fn();
  const view = {
    state: {
      selection: { main: selection },
      sliceDoc: (from: number, to: number) => doc.slice(from, to),
      replaceSelection: (text: string) => ({ inserted: text }),
    },
    dispatch,
    focus,
  };
  return { view, dispatch, focus };
}

afterEach(() => {
  setActiveEditorView(null);
  vi.restoreAllMocks();
});

test('注册与取回当前编辑器视图，传 null 注销', () => {
  const { view } = fakeView({ from: 0, to: 2 });
  setActiveEditorView(view as never);
  expect(getActiveEditorView()).toBe(view);
  setActiveEditorView(null);
  expect(getActiveEditorView()).toBeNull();
});

test('selectedTextForSpeech：有编辑器取选区并去空白，无选区返回空串', () => {
  const { view } = fakeView({ from: 1, to: 3 }, ' 甲乙 ');
  setActiveEditorView(view as never);
  expect(selectedTextForSpeech()).toBe('甲乙');
  setActiveEditorView(fakeView({ from: 1, to: 1 }).view as never);
  expect(selectedTextForSpeech()).toBe('');
});

test('无编辑器时回退页面选区；阅读模式插入返回 false，编辑模式在光标处替换并聚焦', () => {
  const selection = vi.spyOn(globalThis, 'getSelection').mockReturnValue({
    toString: () => '  页面选中  ',
  } as unknown as Selection);
  expect(selectedTextForSpeech()).toBe('页面选中');
  expect(insertMarkdownAtCursor('![a](attachments/a.png)')).toBe(false);

  const { view, dispatch, focus } = fakeView({ from: 2, to: 2 });
  setActiveEditorView(view as never);
  expect(insertMarkdownAtCursor('![a](attachments/a.png)')).toBe(true);
  expect(dispatch).toHaveBeenCalledWith({ inserted: '![a](attachments/a.png)' });
  expect(focus).toHaveBeenCalledTimes(1);
  selection.mockReturnValue(null);
  setActiveEditorView(null);
  expect(selectedTextForSpeech()).toBe('');
});
