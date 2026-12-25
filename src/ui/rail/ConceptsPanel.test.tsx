import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import type { ConceptNotesState } from '@kernel';
import type { ConceptNotesService } from '@services';
import { ConceptsPanel } from './ConceptsPanel';

function memoryService(): ConceptNotesService {
  const data = new Map<string, ConceptNotesState>();
  return {
    load: async (noteId) => data.get(noteId) ?? { terms: [], notes: {} },
    save: async (noteId, state) => {
      data.set(noteId, state);
    },
    remove: async (noteId) => {
      data.delete(noteId);
    },
  };
}

test('手动添加概念后才出现，点开写解释并在重挂载后恢复', async () => {
  const concepts = memoryService();
  const { unmount } = render(<ConceptsPanel noteId="n1" concepts={concepts} />);
  expect(await screen.findByText('还没有手动添加的概念。')).toBeInTheDocument();

  await userEvent.type(screen.getByLabelText('添加概念'), '备份策略');
  await userEvent.click(screen.getByRole('button', { name: '添加' }));

  expect(screen.getByRole('button', { name: '概念 备份策略' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  const box = screen.getByRole('textbox', { name: '备份策略 的解释' });
  await userEvent.type(box, '每周一次全量');

  unmount();
  render(<ConceptsPanel noteId="n1" concepts={concepts} />);
  expect(await screen.findByRole('button', { name: '概念 备份策略' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '概念 备份策略' }));
  expect(screen.getByRole('textbox', { name: '备份策略 的解释' })).toHaveValue('每周一次全量');
});

test('重复概念不重复添加，删除后永久移除且不再提供恢复', async () => {
  render(<ConceptsPanel noteId="n1" />);
  const input = screen.getByLabelText('添加概念');
  await userEvent.type(input, 'rsync{enter}');
  await userEvent.type(input, ' rsync {enter}');
  expect(screen.getAllByRole('button', { name: '概念 rsync' })).toHaveLength(1);

  await userEvent.click(screen.getByRole('button', { name: '概念 rsync' }));
  await userEvent.click(screen.getByRole('button', { name: '删除概念 rsync' }));
  expect(screen.queryByRole('button', { name: '概念 rsync' })).toBeNull();
  expect(screen.queryByRole('button', { name: /恢复已删除概念/ })).toBeNull();
  expect(screen.getByText('还没有手动添加的概念。')).toBeInTheDocument();
});
