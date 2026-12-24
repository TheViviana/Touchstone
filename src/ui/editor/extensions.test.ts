import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, expect, test, vi } from 'vitest';
import { editorExtensions } from './extensions';

const views: EditorView[] = [];

function mount(options: Parameters<typeof editorExtensions>[0]): EditorView {
  const parent = document.createElement('div');
  document.body.append(parent);
  const view = new EditorView({
    parent,
    state: EditorState.create({ doc: '', extensions: editorExtensions(options) }),
  });
  views.push(view);
  return view;
}

function filesOf(files: File[]): FileList {
  return {
    length: files.length,
    item: (index: number) => files[index] ?? null,
    [Symbol.iterator]: () => files[Symbol.iterator](),
  } as unknown as FileList;
}

function dispatchWith(
  view: EditorView,
  type: string,
  payload: 'clipboardData' | 'dataTransfer',
  files: File[],
) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, payload, {
    value: { files: filesOf(files), types: [], items: [], getData: () => '' },
  });
  view.contentDOM.dispatchEvent(event);
  return event;
}

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
});

test('没有附件服务时只挂查找、选区高亮、快捷键与补全', () => {
  expect(editorExtensions({ getNotes: () => [] })).toHaveLength(4);
});

test('注入附件服务后额外挂载粘贴与拖入处理', () => {
  expect(editorExtensions({ getNotes: () => [], onAttachImage: async () => null })).toHaveLength(5);
});

test('粘贴图片写入附件后插入 Markdown 片段', async () => {
  const attach = vi.fn(async () => 'attachments/9f.png');
  const view = mount({ getNotes: () => [], onAttachImage: attach });
  const image = new File(['x'], '拓扑.png', { type: 'image/png' });

  const event = dispatchWith(view, 'paste', 'clipboardData', [image]);

  await vi.waitFor(() => expect(view.state.doc.toString()).toBe('![拓扑](attachments/9f.png)'));
  expect(attach).toHaveBeenCalledWith(image);
  expect(event.defaultPrevented).toBe(true);
});

test('非图片内容不拦截默认粘贴', () => {
  const attach = vi.fn(async () => 'attachments/1.png');
  const view = mount({ getNotes: () => [], onAttachImage: attach });
  const text = new File(['x'], 'a.txt', { type: 'text/plain' });

  dispatchWith(view, 'paste', 'clipboardData', [text]);

  expect(attach).not.toHaveBeenCalled();
  expect(view.state.doc.toString()).toBe('');
});

test('拖入图片与粘贴同样落附件', async () => {
  const attach = vi.fn(async () => 'attachments/1.png');
  const view = mount({ getNotes: () => [], onAttachImage: attach });
  const image = new File(['x'], 'b.png', { type: 'image/png' });

  const event = dispatchWith(view, 'drop', 'dataTransfer', [image]);

  await vi.waitFor(() => expect(view.state.doc.toString()).toBe('![b](attachments/1.png)'));
  expect(event.defaultPrevented).toBe(true);
});

test('无文件载荷的粘贴与拖入不拦截默认行为', () => {
  const attach = vi.fn(async () => 'attachments/1.png');
  const view = mount({ getNotes: () => [], onAttachImage: attach });
  for (const type of ['paste', 'drop']) {
    const event = new Event(type, { bubbles: true, cancelable: true });
    view.contentDOM.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  }
  expect(attach).not.toHaveBeenCalled();
});

test('文件名无主体时替代文本回退为图片', async () => {
  const attach = vi.fn(async () => 'attachments/1.png');
  const view = mount({ getNotes: () => [], onAttachImage: attach });
  const image = new File(['x'], '.png', { type: 'image/png' });

  dispatchWith(view, 'paste', 'clipboardData', [image]);

  await vi.waitFor(() => expect(view.state.doc.toString()).toBe('![图片](attachments/1.png)'));
});

test('附件写入失败时不插入任何内容', async () => {
  const attach = vi.fn(async () => null);
  const view = mount({ getNotes: () => [], onAttachImage: attach });
  const image = new File(['x'], 'c.png', { type: 'image/png' });

  dispatchWith(view, 'paste', 'clipboardData', [image]);

  await vi.waitFor(() => expect(attach).toHaveBeenCalledWith(image));
  expect(view.state.doc.toString()).toBe('');
});
