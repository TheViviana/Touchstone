import type { EditorView } from '@codemirror/view';
import { afterEach, expect, test, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithServices } from '../../test/render';
import { setActiveEditorView } from '../editor/active-editor';
import { SentencePanel } from './SentencePanel';

afterEach(() => {
  setActiveEditorView(null);
  window.localStorage.clear();
});

function installEditor(bodyRef: { body: string }, selection: { from: number; to: number }) {
  const dispatch = vi.fn((spec: { selection?: { anchor: number; head: number } }) => {
    if (spec.selection) {
      selection.from = spec.selection.anchor;
      selection.to = spec.selection.head;
    }
  });
  const focus = vi.fn();
  const view = {
    get state() {
      return {
        selection: { main: { ...selection } },
        sliceDoc: (from: number, to: number) => bodyRef.body.slice(from, to),
      };
    },
    dispatch,
    focus,
  };
  setActiveEditorView(view as unknown as EditorView);
  return { dispatch, focus };
}

test('句级标注：选中正文创建标注、原文变化提示、定位与删除', async () => {
  const bodyRef = { body: '第一句。第二句。' };
  const selection = { from: 0, to: 0 };
  const { services, rerender } = renderWithServices(
    <SentencePanel noteId="n1" body={bodyRef.body} verdict="open" />,
  );
  await userEvent.click(screen.getByTestId('sentence-panel-trigger'));
  expect(screen.getByTestId('sentence-empty')).toBeInTheDocument();

  // 没有编辑器时提示切换视图。
  await userEvent.click(screen.getByTestId('sentence-begin'));
  expect(screen.getByTestId('sentence-error')).toHaveTextContent('当前没有可用的编辑区');

  const editor = installEditor(bodyRef, selection);
  // 没有选区（from === to）时提示先选中句子。
  await userEvent.click(screen.getByTestId('sentence-begin'));
  expect(screen.getByTestId('sentence-error')).toHaveTextContent('请先在正文中选中');

  // 选中「第二句」后进入草稿。
  selection.from = 4;
  selection.to = 7;
  await userEvent.click(screen.getByTestId('sentence-begin'));
  expect(screen.getByTestId('sentence-draft-quote')).toHaveTextContent('第二句');
  await userEvent.click(screen.getByTestId('sentence-draft-verdict-refuted'));
  fireEvent.change(screen.getByLabelText('句级标注理由'), { target: { value: '  与来源矛盾 ' } });
  await userEvent.click(screen.getByTestId('sentence-save'));

  await waitFor(() =>
    expect(services.assistant.verdictRecords.get('n1')?.annotations).toHaveLength(1),
  );
  const record = services.assistant.verdictRecords.get('n1');
  expect(record).toMatchObject({ verdict: 'open', reason: '', evidence: [] });
  expect(record?.annotations[0]).toMatchObject({
    quote: '第二句',
    start: 4,
    end: 7,
    verdict: 'refuted',
    reason: '与来源矛盾',
  });
  expect(screen.queryByTestId('sentence-draft')).not.toBeInTheDocument();
  expect(screen.getByTestId('sentence-item')).toHaveTextContent('证伪');
  expect(screen.getByTestId('sentence-item')).toHaveTextContent('理由：与来源矛盾');
  expect(screen.getByTestId('sentence-panel-trigger')).toHaveTextContent('句级标注 · 1');

  // 正文被改写后原文找不到：提示「原文已变化」，定位按钮禁用。
  bodyRef.body = '正文已经改写。';
  rerender(<SentencePanel noteId="n1" body={bodyRef.body} verdict="open" />);
  expect(screen.getByTestId('sentence-item')).toHaveAttribute('data-stale', 'true');
  expect(screen.getByTestId('sentence-stale')).toBeInTheDocument();
  expect(screen.getByTestId('sentence-locate')).toBeDisabled();

  // 恢复原文后可定位：选中标注范围并滚动聚焦。
  bodyRef.body = '第一句。第二句。';
  rerender(<SentencePanel noteId="n1" body={bodyRef.body} verdict="open" />);
  await userEvent.click(screen.getByTestId('sentence-locate'));
  expect(editor.dispatch).toHaveBeenCalledWith(
    expect.objectContaining({ selection: { anchor: 4, head: 7 } }),
  );
  expect(editor.focus).toHaveBeenCalled();
  // 定位成功后收起浮窗，让选中的原文直接可见。
  expect(screen.queryByTestId('sentence-panel')).not.toBeInTheDocument();
  await userEvent.click(screen.getByTestId('sentence-panel-trigger'));

  // 没有编辑器时定位给出提示。
  setActiveEditorView(null);
  await userEvent.click(screen.getByTestId('sentence-locate'));
  expect(screen.getByTestId('sentence-error')).toHaveTextContent('当前没有可用的编辑区');

  await userEvent.click(screen.getByTestId('sentence-delete'));
  await waitFor(() => expect(services.assistant.verdictRecords.get('n1')?.annotations).toEqual([]));
  expect(screen.queryByTestId('sentence-item')).not.toBeInTheDocument();
  expect(screen.getByTestId('sentence-empty')).toBeInTheDocument();
});

test('句级标注：保存与删除失败就地提示，取消草稿与切换笔记重置状态', async () => {
  const bodyRef = { body: '第一句。第二句。' };
  const selection = { from: 4, to: 7 };
  installEditor(bodyRef, selection);
  const { services, rerender } = renderWithServices(
    <SentencePanel noteId="n1" body={bodyRef.body} verdict="supported" />,
  );
  await services.assistant.verdictRecords.save({
    noteId: 'n1',
    verdict: 'open',
    reason: '',
    evidence: [],
  });
  await userEvent.click(screen.getByTestId('sentence-panel-trigger'));
  await userEvent.click(screen.getByTestId('sentence-begin'));
  await userEvent.click(screen.getByTestId('sentence-cancel'));
  expect(screen.queryByTestId('sentence-draft')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('sentence-begin'));
  const saveSpy = vi
    .spyOn(services.assistant.verdictRecords, 'saveAnnotation')
    .mockRejectedValue(new Error('磁盘只读'));
  await userEvent.click(screen.getByTestId('sentence-save'));
  await waitFor(() => expect(screen.getByTestId('sentence-error')).toHaveTextContent('磁盘只读'));
  expect(screen.getByTestId('sentence-draft')).toBeInTheDocument();
  saveSpy.mockRestore();

  await userEvent.click(screen.getByTestId('sentence-save'));
  await waitFor(() => expect(screen.getByTestId('sentence-item')).toBeInTheDocument());
  const deleteSpy = vi
    .spyOn(services.assistant.verdictRecords, 'removeAnnotation')
    .mockRejectedValue(new Error('删除失败'));
  await userEvent.click(screen.getByTestId('sentence-delete'));
  await waitFor(() => expect(screen.getByTestId('sentence-error')).toHaveTextContent('删除失败'));
  deleteSpy.mockRestore();

  // 切换笔记时浮窗、草稿与错误提示全部清空。
  rerender(<SentencePanel noteId="n2" body={bodyRef.body} verdict="open" />);
  expect(screen.queryByTestId('sentence-panel')).not.toBeInTheDocument();
  await userEvent.click(screen.getByTestId('sentence-panel-trigger'));
  expect(screen.getByTestId('sentence-empty')).toBeInTheDocument();
});
