import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EditorView } from '@codemirror/view';
import { createRef } from 'react';
import { expect, test, vi } from 'vitest';
import { parseArticleOutline, parseMarkdownDocument } from '@kernel';
import {
  ArticleStage,
  editorLineTop,
  jumpEditorToLine,
  type ArticleStageProps,
} from './ArticleStage';

vi.mock('../editor/MarkdownEditor', () => ({
  default: ({ value }: { value: string }) => <textarea aria-label="正文" value={value} readOnly />,
}));

const source = '# 总览\n\n第一段。\n\n## 部署';
const doc = parseMarkdownDocument(source);
const items = parseArticleOutline(source);

function props(overrides: Partial<ArticleStageProps> = {}): ArticleStageProps {
  return {
    viewMode: 'read',
    body: source,
    doc,
    translation: null,
    outlineItems: items,
    showOutline: true,
    splitScrollRef: createRef<HTMLDivElement>(),
    onOpenWiki: () => undefined,
    onOpenTag: () => undefined,
    notes: [],
    onBodyChange: () => undefined,
    onSave: () => undefined,
    onScrollRatio: () => undefined,
    ...overrides,
  };
}

test('阅读模式渲染正文、点阵大纲与译文卡片', () => {
  render(
    <ArticleStage
      {...props()}
      translation={{
        status: 'done',
        segments: [{ index: 1, source: '第一段。', text: 'First paragraph.' }],
      }}
    />,
  );
  expect(screen.getByLabelText('阅读视图')).toBeInTheDocument();
  expect(screen.getByRole('note', { name: '译文' })).toHaveTextContent('First paragraph.');
  expect(screen.getByRole('navigation', { name: '文章大纲' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '二级标题：部署' })).toBeInTheDocument();
});

test('隐藏大纲时阅读模式不渲染点阵', () => {
  render(<ArticleStage {...props({ showOutline: false })} />);
  expect(screen.queryByRole('navigation', { name: '文章大纲' })).toBeNull();
});

test('没有文档时阅读模式整块不渲染', () => {
  const { container } = render(<ArticleStage {...props({ doc: null })} />);
  expect(container).toBeEmptyDOMElement();
});

test('分栏模式同时渲染编辑区与阅读预览的点阵', async () => {
  render(<ArticleStage {...props({ viewMode: 'split' })} />);
  expect(await screen.findByLabelText('正文')).toBeInTheDocument();
  expect(screen.getByLabelText('分栏预览')).toBeInTheDocument();
  // 编辑区与预览各一套点阵。
  expect(screen.getAllByRole('navigation', { name: '文章大纲' })).toHaveLength(2);
});

test('编辑模式只有编辑区点阵，编辑器未就绪时点击大纲安全空转', async () => {
  render(<ArticleStage {...props({ viewMode: 'edit' })} />);
  expect(await screen.findByLabelText('正文')).toBeInTheDocument();
  expect(screen.queryByLabelText('分栏预览')).toBeNull();
  expect(screen.getAllByRole('navigation', { name: '文章大纲' })).toHaveLength(1);
  await userEvent.click(screen.getByRole('button', { name: '二级标题：部署' }));
  // 等待滚动高亮的 rAF 执行：编辑器未就绪时行坐标返回 null。
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '二级标题：部署' })).toBeInTheDocument(),
  );
});

test('编辑模式跳转与行号坐标：越界行号自动夹到文档范围', () => {
  const view = {
    state: { doc: { lines: 5, line: (number: number) => ({ from: number * 10 }) } },
    dispatch: vi.fn(),
    focus: vi.fn(),
    documentTop: 7,
    lineBlockAt: vi.fn(() => ({ top: 3 })),
  } as unknown as EditorView;

  jumpEditorToLine(view, 99);
  expect(view.dispatch).toHaveBeenCalledWith(
    expect.objectContaining({ selection: { anchor: 50 } }),
  );
  expect(view.focus).toHaveBeenCalled();

  expect(editorLineTop(view, 0)).toBe(10);
  expect(editorLineTop(view, 3)).toBe(10);
});
