import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { CitationInspector } from './CitationInspector';

test('未选引用时展示空态提示', () => {
  render(<CitationInspector citation={null} onOpenNote={() => {}} />);

  expect(screen.getByTestId('citation-inspector')).toHaveTextContent('点选答案里的引用编号');
});

test('历史文档展示缺失字段占位与历史提示，不提供打开笔记入口', () => {
  render(
    <CitationInspector
      hidden
      citation={{
        doc: '旧文档',
        chunkId: '',
        section: undefined,
        text: undefined,
        noteId: null,
        historical: true,
        stale: true,
        snippet: { start: 0, end: 4 },
      }}
      onOpenNote={() => {}}
    />,
  );

  expect(screen.getByTestId('citation-inspector')).toHaveAttribute('hidden');
  expect(screen.getByTestId('citation-inspector')).toHaveTextContent('历史文档，无对应笔记');
  expect(screen.getByTestId('citation-inspector')).toHaveTextContent('正文已改动');
  expect(screen.getAllByText('—')).toHaveLength(4);
  expect(screen.queryByTestId('citation-open')).not.toBeInTheDocument();
});

test('可跳转引用展示重排分，片段未定位时标注原文缺失', () => {
  const onOpenNote = vi.fn();
  render(
    <CitationInspector
      citation={{
        doc: '备份策略',
        chunkId: 'c-1',
        section: '恢复',
        text: undefined,
        rrScore: 0.91234,
        noteId: 'note-1',
        historical: false,
        stale: false,
        snippet: null,
      }}
      onOpenNote={onOpenNote}
    />,
  );

  expect(screen.getByTestId('citation-inspector')).toHaveTextContent('0.912');
  expect(screen.getByTestId('citation-inspector')).toHaveTextContent('原文未定位');
  fireEvent.click(screen.getByTestId('citation-open'));
  expect(onOpenNote).toHaveBeenCalledWith('note-1');
});

test('改名重发后旧标题引用仍按 noteId 回到同一篇笔记（T4 · E4 回归）', () => {
  const onOpenNote = vi.fn();
  render(
    <CitationInspector
      citation={{
        doc: '砚/未分类/旧发布标题.md',
        chunkId: 'c-rename',
        section: '旧章节',
        text: '旧版本片段',
        noteId: 'note-renamed',
        historical: false,
        stale: false,
        snippet: { start: 0, end: 5 },
      }}
      onOpenNote={onOpenNote}
    />,
  );

  // 引用标题可以停留在历史发布标题，但回跳只认 noteId，不按标题重新匹配。
  expect(screen.getByTestId('citation-inspector')).toHaveTextContent('旧发布标题.md');
  expect(screen.queryByText('历史文档，无对应笔记')).not.toBeInTheDocument();
  fireEvent.click(screen.getByTestId('citation-open'));
  expect(onOpenNote).toHaveBeenCalledWith('note-renamed');
});

test('点击右侧引用卡片任意区域都能直接打开原文笔记', () => {
  const onOpenNote = vi.fn();
  render(
    <CitationInspector
      citation={{
        doc: '历史同步文档.md',
        chunkId: 'c-2',
        section: '章节',
        text: '原文片段',
        noteId: 'note-sync',
        historical: false,
        stale: false,
        snippet: { start: 0, end: 4 },
      }}
      onOpenNote={onOpenNote}
    />,
  );

  fireEvent.click(screen.getByTestId('citation-item'));
  expect(onOpenNote).toHaveBeenCalledWith('note-sync');
  fireEvent.click(screen.getByTestId('citation-open'));
  expect(onOpenNote).toHaveBeenCalledTimes(2);
});
