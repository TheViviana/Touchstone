import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';
import { ConceptsPanel } from './ConceptsPanel';

const concepts = [
  { term: '备份策略', count: 2, source: 'heading' as const },
  { term: 'rsync', count: 4, source: 'emphasis' as const },
];

beforeEach(() => {
  window.localStorage.clear();
});

test('点概念展开解释格子，输入写入本地存储并可在重挂载后恢复', async () => {
  const { unmount } = render(<ConceptsPanel noteId="n1" concepts={concepts} />);
  await userEvent.click(screen.getByRole('button', { name: '概念 备份策略' }));

  const box = screen.getByRole('textbox', { name: '备份策略 的解释' });
  await userEvent.type(box, '每周一次全量');

  expect(window.localStorage.getItem('touchstone.concepts.v1.n1')).toContain('每周一次全量');
  expect(screen.getByRole('button', { name: '概念 备份策略' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );

  unmount();
  render(<ConceptsPanel noteId="n1" concepts={concepts} />);
  await userEvent.click(screen.getByRole('button', { name: '概念 备份策略' }));
  expect(screen.getByRole('textbox', { name: '备份策略 的解释' })).toHaveValue('每周一次全量');
});

test('打开解释后删除该概念会连带收起格子', async () => {
  render(<ConceptsPanel noteId="n1" concepts={concepts} />);
  await userEvent.click(screen.getByRole('button', { name: '概念 rsync' }));
  expect(screen.getByRole('textbox', { name: 'rsync 的解释' })).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: '删除概念 rsync' }));
  expect(screen.queryByRole('textbox', { name: 'rsync 的解释' })).toBeNull();
});

test('删除概念后从列表移除，可一键恢复', async () => {
  render(<ConceptsPanel noteId="n1" concepts={concepts} />);

  await userEvent.click(screen.getByRole('button', { name: '删除概念 rsync' }));
  expect(screen.queryByRole('button', { name: '概念 rsync' })).toBeNull();

  await userEvent.click(screen.getByRole('button', { name: /恢复已删除概念/ }));
  expect(screen.getByRole('button', { name: '概念 rsync' })).toBeInTheDocument();
});

test('没有概念与全部删除都有空态', async () => {
  const { rerender } = render(<ConceptsPanel noteId="n1" concepts={[]} />);
  expect(screen.getByText('正文里还没有可提取的概念。')).toBeInTheDocument();

  rerender(<ConceptsPanel noteId="n1" concepts={concepts} />);
  await userEvent.click(screen.getByRole('button', { name: '删除概念 备份策略' }));
  await userEvent.click(screen.getByRole('button', { name: '删除概念 rsync' }));
  expect(screen.getByText('概念都被手动删除了。')).toBeInTheDocument();
});
