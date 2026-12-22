import { act, render } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

const cm = vi.hoisted(() => ({
  doc: '',
  view: null as null | {
    state: { doc: { toString(): string } };
    dispatch(spec: { changes: { from: number; to: number; insert: string } }): void;
  },
  updateListener: null as
    null | ((update: { docChanged: boolean; state: { doc: { toString(): string } } }) => void),
  saveBinding: null as null | { key: string; run: () => boolean },
}));

vi.mock('@codemirror/state', () => ({
  EditorState: {
    create: ({ doc }: { doc: string }) => ({ doc: { toString: () => doc } }),
  },
}));

vi.mock('@codemirror/view', () => {
  class EditorView {
    static lineWrapping = {};
    static contentAttributes = { of: () => ({}) };
    static domEventHandlers = { of: () => ({}) };
    static updateListener = {
      of: (listener: typeof cm.updateListener) => {
        cm.updateListener = listener;
        return {};
      },
    };
    state: { doc: { toString(): string } };

    constructor({ state }: { state: { doc: { toString(): string } } }) {
      this.state = state;
      cm.view = this;
      cm.doc = state.doc.toString();
    }

    dispatch(spec: { changes: { from: number; to: number; insert: string } }) {
      this.state = { doc: { toString: () => spec.changes.insert } };
      cm.updateListener?.({ docChanged: true, state: this.state });
    }

    destroy() {
      cm.view = null;
    }
  }
  return {
    EditorView,
    lineNumbers: () => ({}),
    keymap: {
      of: (bindings: { key: string; run: () => boolean }[]) => {
        const save = bindings.find((binding) => binding.key === 'Mod-s');
        if (save) cm.saveBinding = save;
        return {};
      },
    },
  };
});

vi.mock('@codemirror/lang-markdown', () => ({ markdown: () => ({}) }));
vi.mock('@codemirror/commands', () => ({
  defaultKeymap: [],
  historyKeymap: [],
  history: () => ({}),
}));
vi.mock('@codemirror/search', () => ({
  search: () => ({}),
  highlightSelectionMatches: () => ({}),
  searchKeymap: [],
}));
vi.mock('@codemirror/autocomplete', () => ({ autocompletion: () => ({}) }));

import { MarkdownEditor } from './MarkdownEditor';

test('挂载时载入当前正文并把变更上报', () => {
  const onChange = vi.fn();
  render(<MarkdownEditor value="# 标题" onChange={onChange} onSave={() => {}} />);

  expect(cm.doc).toBe('# 标题');
  act(() => cm.view?.dispatch({ changes: { from: 0, to: 5, insert: '# 新标题' } }));
  expect(onChange).toHaveBeenCalledWith('# 新标题');
});

test('Mod-s 调用保存回调', () => {
  const onSave = vi.fn();
  render(<MarkdownEditor value="" onChange={() => {}} onSave={onSave} />);

  expect(cm.saveBinding?.key).toBe('Mod-s');
  act(() => {
    cm.saveBinding?.run();
  });
  expect(onSave).toHaveBeenCalledTimes(1);
});

test('外部值变化同步进编辑器', () => {
  const { rerender } = render(<MarkdownEditor value="A" onChange={() => {}} onSave={() => {}} />);
  rerender(<MarkdownEditor value="B" onChange={() => {}} onSave={() => {}} />);

  expect(cm.view?.state.doc.toString()).toBe('B');
});
