import type { Note } from '@kernel';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { NoteList } from './NoteList';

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
