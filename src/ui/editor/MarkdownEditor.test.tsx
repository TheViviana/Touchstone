import { act, render } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';

type DispatchSpec = {
  changes?: { from: number; to: number; insert: string };
  insert?: string;
  effects?: unknown;
};

const cm = vi.hoisted(() => ({
  doc: '',
  view: null as null | {
    state: { doc: { toString(): string }; replaceSelection(insert: string): { insert: string } };
    dispatch(spec: DispatchSpec): void;
  },
  updateListener: null as
    null | ((update: { docChanged: boolean; state: { doc: { toString(): string } } }) => void),
  saveBinding: null as null | { key: string; run: () => boolean },
  domHandlers: null as null | {
    paste?: (event: unknown, view: unknown) => boolean;
    drop?: (event: unknown, view: unknown) => boolean;
  },
  scrollListener: null as null | (() => void),
  scrollRemoved: null as null | (() => void),
  noScroller: false,
  dispatches: [] as DispatchSpec[],
  scroller: { scrollHeight: 100, clientHeight: 40, scrollTop: 30 },
}));

beforeEach(() => {
  cm.dispatches = [];
  cm.scroller = { scrollHeight: 100, clientHeight: 40, scrollTop: 30 };
  cm.noScroller = false;
  cm.domHandlers = null;
  cm.scrollListener = null;
  cm.scrollRemoved = null;
});

function editorState(doc: string) {
  return {
    doc: { toString: () => doc },
    replaceSelection: (insert: string) => ({ insert }),
  };
}

vi.mock('@codemirror/state', () => ({
  EditorState: {
    create: ({ doc }: { doc: string }) => ({ doc: { toString: () => doc } }),
  },
  Compartment: class Compartment {
    of(extension: unknown) {
      return { compartment: this, extension };
    }
    reconfigure(extension: unknown) {
      return { reconfigure: extension };
    }
  },
}));

vi.mock('@codemirror/view', () => {
  class EditorView {
    static lineWrapping = {};
    static contentAttributes = { of: () => ({}) };
    static domEventHandlers = (handlers: {
      paste?: (event: unknown, view: unknown) => boolean;
      drop?: (event: unknown, view: unknown) => boolean;
    }) => {
      cm.domHandlers = handlers;
      return {};
    };
    static updateListener = {
      of: (listener: typeof cm.updateListener) => {
        cm.updateListener = listener;
        return {};
      },
    };
    state = editorState('');
    scrollDOM:
      | undefined
      | {
          scrollHeight: number;
          clientHeight: number;
          scrollTop: number;
          addEventListener: (type: string, listener: () => void) => void;
          removeEventListener: (type: string, listener: () => void) => void;
        };

    constructor({ state }: { state: { doc: { toString(): string } } }) {
      this.state = editorState(state.doc.toString());
      cm.view = this as unknown as typeof cm.view;
      cm.doc = state.doc.toString();
      if (!cm.noScroller) {
        this.scrollDOM = {
          get scrollHeight() {
            return cm.scroller.scrollHeight;
          },
          get clientHeight() {
            return cm.scroller.clientHeight;
          },
          get scrollTop() {
            return cm.scroller.scrollTop;
          },
          addEventListener: (_type: string, listener: () => void) => {
            cm.scrollListener = listener;
          },
          removeEventListener: (_type: string, listener: () => void) => {
            cm.scrollRemoved = listener;
          },
        };
      }
    }

    dispatch(spec: DispatchSpec) {
      // 仅记录文档变更；Compartment 重配这类 effect 派发不改变正文。
      if (!spec.changes && spec.insert === undefined) return;
      cm.dispatches.push(spec);
      const insert = spec.changes ? spec.changes.insert : (spec.insert ?? '');
      this.state = editorState(insert);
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

test('外部值变化同步进编辑器，值未变时不重复派发', () => {
  const { rerender } = render(<MarkdownEditor value="A" onChange={() => {}} onSave={() => {}} />);
  rerender(<MarkdownEditor value="A" onChange={() => {}} onSave={() => {}} />);
  expect(cm.dispatches).toHaveLength(0);

  rerender(<MarkdownEditor value="B" onChange={() => {}} onSave={() => {}} />);

  expect(cm.view?.state.doc.toString()).toBe('B');
  expect(cm.dispatches).toHaveLength(1);
});

test('非文档变更的更新不触发 onChange；滚动按比例回调并在高度相等时归零', () => {
  const onChange = vi.fn();
  const onScrollRatio = vi.fn();
  render(
    <MarkdownEditor
      value="正文"
      onChange={onChange}
      onSave={() => {}}
      onScrollRatio={onScrollRatio}
    />,
  );

  act(() => cm.updateListener?.({ docChanged: false, state: { doc: { toString: () => '忽略' } } }));
  expect(onChange).not.toHaveBeenCalled();

  cm.scroller = { scrollHeight: 100, clientHeight: 40, scrollTop: 30 };
  act(() => cm.scrollListener?.());
  expect(onScrollRatio).toHaveBeenLastCalledWith(0.5);

  cm.scroller = { scrollHeight: 40, clientHeight: 40, scrollTop: 0 };
  act(() => cm.scrollListener?.());
  expect(onScrollRatio).toHaveBeenLastCalledWith(0);
});

test('onViewReady 在挂载与卸载时收到视图与空值，滚动监听同步解绑', () => {
  const onViewReady = vi.fn();
  const { unmount } = render(
    <MarkdownEditor value="" onChange={() => {}} onSave={() => {}} onViewReady={onViewReady} />,
  );

  expect(onViewReady).toHaveBeenCalledWith(cm.view);
  unmount();
  expect(onViewReady).toHaveBeenLastCalledWith(null);
  expect(cm.scrollRemoved).toBe(cm.scrollListener);
});

test('没有滚动容器时编辑器仍可挂载与卸载', () => {
  cm.noScroller = true;
  try {
    const onScrollRatio = vi.fn();
    const { unmount } = render(
      <MarkdownEditor
        value=""
        onChange={() => {}}
        onSave={() => {}}
        onScrollRatio={onScrollRatio}
      />,
    );
    unmount();
    expect(onScrollRatio).not.toHaveBeenCalled();
  } finally {
    cm.noScroller = false;
  }
});

test('注入 onAttachImage 时粘贴图片回调附件服务并插入 Markdown', async () => {
  const attach = vi.fn(async () => 'attachments/a.png');
  render(<MarkdownEditor value="" onChange={() => {}} onSave={() => {}} onAttachImage={attach} />);
  cm.dispatches = [];

  const preventDefault = vi.fn();
  const file = new File(['x'], '图.png', { type: 'image/png' });
  let handled = false;
  act(() => {
    handled =
      cm.domHandlers?.paste?.({ clipboardData: { files: [file] }, preventDefault }, cm.view) ??
      false;
  });

  expect(handled).toBe(true);
  expect(preventDefault).toHaveBeenCalled();
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(attach).toHaveBeenCalledWith(file);
  expect(cm.dispatches.at(-1)).toEqual({ insert: '![图](attachments/a.png)' });
});

test('拖入非图片文件交回默认行为；移除附件回调后拖入图片得到空路径', async () => {
  const attach = vi.fn(async () => null);
  const { rerender } = render(
    <MarkdownEditor value="" onChange={() => {}} onSave={() => {}} onAttachImage={attach} />,
  );

  const text = new File(['x'], 'a.txt', { type: 'text/plain' });
  expect(
    cm.domHandlers?.drop?.({ dataTransfer: { files: [text] }, preventDefault: vi.fn() }, cm.view),
  ).toBe(false);

  rerender(<MarkdownEditor value="" onChange={() => {}} onSave={() => {}} />);
  cm.dispatches = [];
  const image = new File(['x'], 'b.png', { type: 'image/png' });
  act(() => {
    cm.domHandlers?.drop?.({ dataTransfer: { files: [image] }, preventDefault: vi.fn() }, cm.view);
  });
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(cm.dispatches).toHaveLength(0);
});
