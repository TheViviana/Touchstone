import type { AskCitation } from '@services';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { CitationCard } from './CitationCard';

function citation(overrides: Partial<AskCitation> = {}): AskCitation {
  return {
    doc: '金石/备份/备份策略.md',
    chunkId: 'c1',
    text: '每周全量备份',
    section: '## 频率',
    rrScore: 0.82,
    noteId: 'note-a',
    noteTitle: '备份策略',
    historical: false,
    stale: false,
    snippet: { start: 0, end: 6 },
    ...overrides,
  };
}

test('T3 历史文档只显示说明，不渲染「打开笔记」按钮', () => {
  render(
    <CitationCard citation={citation({ historical: true, noteId: null })} onOpen={() => {}} />,
  );

  expect(screen.getByText('历史文档，无对应笔记')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '打开笔记' })).toBeNull();
});

test('T2 笔记已改版本时显示版本提示，缺失字段显示破折号', async () => {
  const onOpen = vi.fn();
  render(
    <CitationCard
      citation={citation({
        stale: true,
        section: undefined,
        rrScore: undefined,
        chunkId: undefined,
      })}
      onOpen={onOpen}
    />,
  );

  expect(screen.getByText('笔记已更新，引用可能已过期')).toBeInTheDocument();
  expect(screen.getByText(/相关度 —/)).toBeInTheDocument();
  expect(screen.getByText(/章节 —/)).toBeInTheDocument();
  expect(screen.getByText(/块 —/)).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: '打开笔记' }));
  expect(onOpen).toHaveBeenCalledWith('note-a');
});

test('T1 片段定位失败时展示原文摘录并保留打开笔记', () => {
  render(
    <CitationCard
      citation={citation({ snippet: null, text: '正文里没有的片段' })}
      onOpen={() => {}}
    />,
  );

  expect(screen.getByText('正文里没有的片段')).toBeInTheDocument();
  expect(screen.getByText('片段未在正文中定位，已展示原始摘录')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '打开笔记' })).toBeInTheDocument();
});

test('片段定位成功时给出已定位提示', () => {
  render(<CitationCard citation={citation()} onOpen={() => {}} />);
  expect(screen.getByText('片段已在正文中定位')).toBeInTheDocument();
});
