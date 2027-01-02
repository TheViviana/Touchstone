import { fnv1a64 } from '@kernel';
import type { Note } from '@kernel';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { NoteList, verdictReasonState, verdictWaitDays } from './NoteList';

function note(tag: string): Note {
  return {
    id: `n-${tag}`,
    title: `笔记 ${tag}`,
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z',
    status: 'draft',
    verdict: 'open',
    tags: [tag],
    source: { kind: 'manual', path: '', sha256: '', importedAt: '2026-12-24T00:00:00.000Z' },
    cleaning: { mode: 'fidelity', report: '', coverage: 1 },
    rag: {
      docId: null,
      publishedTitle: null,
      publishedAt: null,
      contentHash: null,
      workspace: 'rag2',
    },
    body: '',
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

const tags = Array.from({ length: 10 }, (_, index) => ({
  tag: `标签${index + 1}`,
  count: 10 - index,
}));

function renderList(overrides: Partial<Parameters<typeof NoteList>[0]> = {}) {
  const onTag = vi.fn();
  render(
    <NoteList
      notes={[note('标签1')]}
      activeId={null}
      query=""
      issues={[]}
      tags={tags}
      tagFilter={null}
      status="ready"
      stats={{ notes: 1, tags: 10, verified: 0, open: 1 }}
      hidden={false}
      onOpen={vi.fn()}
      onCreate={vi.fn()}
      onQuery={vi.fn()}
      onTag={onTag}
      {...overrides}
    />,
  );
  return { onTag };
}

test('标签超过 8 个时折叠，能展开全部并收起，隐藏标签可点击筛选', async () => {
  const { onTag } = renderList();
  expect(screen.getByRole('button', { name: /#标签8/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /#标签9/ })).not.toBeInTheDocument();
  const toggle = screen.getByRole('button', { name: '展开全部 10 个标签' });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');

  await userEvent.click(toggle);
  expect(screen.getByRole('button', { name: /#标签9/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /#标签10/ })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '收起标签' })).toHaveAttribute('aria-expanded', 'true');

  await userEvent.click(screen.getByRole('button', { name: /#标签10/ }));
  expect(onTag).toHaveBeenCalledWith('标签10');

  await userEvent.click(screen.getByRole('button', { name: '收起标签' }));
  expect(screen.queryByRole('button', { name: /#标签9/ })).not.toBeInTheDocument();
});

test('已选中的标签不在折叠预览内时仍保持可见，点击可取消筛选', async () => {
  const { onTag } = renderList({ tagFilter: '标签10' });
  const selected = screen.getByRole('button', { name: /#标签10/ });
  expect(selected).toHaveAttribute('aria-pressed', 'true');

  await userEvent.click(selected);
  expect(onTag).toHaveBeenCalledWith(null);
});

test('按结论筛选只显示对应状态的笔记，并可恢复全部', async () => {
  const supported = { ...note('a'), id: 'n-a', title: '支持笔记', verdict: 'supported' as const };
  const refuted = { ...note('b'), id: 'n-b', title: '证伪笔记', verdict: 'refuted' as const };
  renderList({ notes: [supported, refuted] });

  await userEvent.click(screen.getByTestId('verdict-filter-refuted'));
  expect(screen.getByText('证伪笔记')).toBeInTheDocument();
  expect(screen.queryByText('支持笔记')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('verdict-filter-open'));
  expect(screen.getByText('该结论状态下没有笔记。')).toBeInTheDocument();

  await userEvent.click(screen.getByTestId('verdict-filter-all'));
  expect(screen.getByText('支持笔记')).toBeInTheDocument();
  expect(screen.getByText('证伪笔记')).toBeInTheDocument();
});

test('列表显示同步状态并支持只看待同步筛选', async () => {
  const draft = { ...note('d'), id: 'n-d', title: '草稿笔记' };
  const stale = { ...note('s'), id: 'n-s', title: '过期笔记' };
  const pending = { ...note('p'), id: 'n-p', title: '待审核笔记' };
  const synced = { ...note('y'), id: 'n-y', title: '已同步笔记' };
  renderList({
    notes: [draft, stale, pending, synced],
    syncStates: {
      'n-d': 'draft',
      'n-s': 'stale',
      'n-p': 'pending-review',
      'n-y': 'synced',
    },
  });

  expect(screen.getAllByTestId('note-sync').map((item) => item.textContent)).toEqual([
    '草稿',
    '已过期',
    '待审核',
    '已同步',
  ]);
  const filter = screen.getByTestId('sync-filter');
  expect(filter).toHaveAttribute('aria-pressed', 'false');

  await userEvent.click(filter);
  expect(filter).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('过期笔记')).toBeInTheDocument();
  expect(screen.getByText('待审核笔记')).toBeInTheDocument();
  expect(screen.queryByText('草稿笔记')).not.toBeInTheDocument();
  expect(screen.queryByText('已同步笔记')).not.toBeInTheDocument();

  await userEvent.click(filter);
  expect(screen.getByText('草稿笔记')).toBeInTheDocument();
  expect(screen.getByText('已同步笔记')).toBeInTheDocument();
});

test('只看待同步无结果时显示专门空态', async () => {
  renderList({
    notes: [{ ...note('a'), id: 'n-a', title: '已同步笔记' }],
    syncStates: { 'n-a': 'synced' },
  });
  await userEvent.click(screen.getByTestId('sync-filter'));
  expect(screen.getByText('没有待同步的笔记。')).toBeInTheDocument();
});

test('未注入同步状态时隐藏筛选与同步标记', () => {
  renderList({ notes: [{ ...note('b'), id: 'n-b', title: '普通笔记' }] });
  expect(screen.queryByTestId('sync-filter')).not.toBeInTheDocument();
  expect(screen.queryByTestId('note-sync')).not.toBeInTheDocument();
});

test('待验证筛选按等待最久排序，并显示理由记录状态与等待天数', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-30T00:00:00.000Z'));
  const oldNote = {
    ...note('old'),
    id: 'n-old',
    title: '最早待验证',
    updatedAt: '2026-12-20T00:00:00.000Z',
    body: '旧正文',
  };
  const recentNote = {
    ...note('recent'),
    id: 'n-recent',
    title: '刚记录待验证',
    updatedAt: '2026-12-01T00:00:00.000Z',
    body: '新正文',
  };
  const staleNote = {
    ...note('stale'),
    id: 'n-stale',
    title: '过期待验证',
    updatedAt: '2026-12-10T00:00:00.000Z',
    body: '被改过的正文',
  };
  const records = {
    'n-recent': {
      noteId: 'n-recent',
      verdict: 'open' as const,
      reason: '刚记的理由',
      evidence: [],
      annotations: [],
      history: [],
      updatedAt: '2026-12-29T00:00:00.000Z',
      noteHash: fnv1a64('新正文'),
    },
    'n-stale': {
      noteId: 'n-stale',
      verdict: 'open' as const,
      reason: '旧理由',
      evidence: [],
      annotations: [],
      history: [],
      updatedAt: '2026-12-25T00:00:00.000Z',
      noteHash: fnv1a64('原来的正文'),
    },
  };
  renderList({ notes: [recentNote, oldNote, staleNote], verdictRecords: records });
  // 默认列表不显示队列信息，保持原有单行高度。
  expect(screen.getAllByTestId('note-row')[0]).not.toHaveTextContent('等待');

  await userEvent.click(screen.getByTestId('verdict-filter-open'));
  const rows = screen.getAllByTestId('note-row');
  expect(rows.map((row) => row.querySelector('.note-item__title')?.textContent)).toEqual([
    '最早待验证',
    '过期待验证',
    '刚记录待验证',
  ]);
  expect(rows[0]).toHaveAttribute('data-reason-state', 'missing');
  expect(rows[0]).toHaveTextContent('待验证 · 未记录理由 · 等待 10 天');
  expect(rows[1]).toHaveAttribute('data-reason-state', 'stale');
  expect(rows[1]).toHaveTextContent('待验证 · 理由已过期 · 等待 5 天');
  expect(rows[2]).toHaveAttribute('data-reason-state', 'recorded');
  expect(rows[2]).toHaveTextContent('待验证 · 已记录理由 · 等待 1 天');
});

test('证据条目也算已记录理由；非法时间不参与等待天数计算', () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-30T00:00:00.000Z'));
  const target = note('x');
  const record = {
    noteId: 'n-x',
    verdict: 'open' as const,
    reason: '',
    evidence: [{ kind: 'page' as const, text: '第 1 页', locator: '1' }],
    annotations: [],
    history: [],
    updatedAt: '2026-12-28T00:00:00.000Z',
  };
  expect(verdictReasonState(target, record)).toBe('recorded');
  expect(verdictWaitDays(target, record, Date.parse('2026-12-30T00:00:00.000Z'))).toBe(2);
  expect(verdictReasonState(target, undefined)).toBe('missing');
  expect(
    verdictWaitDays(
      { ...target, updatedAt: 'not-a-date' },
      undefined,
      Date.parse('2026-12-30T00:00:00.000Z'),
    ),
  ).toBeNull();
});
