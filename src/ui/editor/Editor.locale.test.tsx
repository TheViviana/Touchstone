import type { ImageService, WorkspaceStore } from '@services';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { CommandPalette } from './CommandPalette';
import { ImageGenPanel } from './ImageGenPanel';
import { NoteTools } from './NoteTools';

vi.mock('./active-editor', () => ({
  insertMarkdownAtCursor: vi.fn(),
  selectedTextForSpeech: vi.fn(() => ''),
}));

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = '';
  delete document.documentElement.dataset.locale;
});

function englishServices() {
  const services = createTestServices();
  services.locale.set('en');
  return services;
}

function fakeImage(overrides: Partial<ImageService> = {}): ImageService {
  return {
    listModels: vi.fn(async () => ['dall-e-3']),
    probe: vi.fn(async () => ({ model: 'dall-e-3', models: ['dall-e-3'] })),
    defaults: vi.fn(async () => ({ size: '1024x1024', count: 1, sizes: ['1024x1024'] })),
    generate: vi.fn(async () => ({
      model: 'dall-e-3',
      images: [
        { id: 'img-1', bytes: new Uint8Array([1, 2]), mediaType: 'image/png', extension: 'png' },
      ],
    })),
    save: vi.fn(async () => 'attachments/a.png'),
    markdown: vi.fn((path: string, alt: string) => `![${alt}](${path})`),
    ...overrides,
  };
}

function fakeStore(): WorkspaceStore {
  const snapshot = { active: { id: 'n1', title: '笔记', body: '正文' } };
  return {
    subscribe: () => () => undefined,
    getSnapshot: () => snapshot,
    updateBody: vi.fn(),
    updateTitle: vi.fn(),
  } as unknown as WorkspaceStore;
}

test('English：ImageGenPanel 标签、空提示词校验、预览状态与确认按钮为英文', async () => {
  const services = englishServices();
  const svc = fakeImage();
  const onInsert = vi.fn();
  renderWithServices(
    <ImageGenPanel
      image={svc}
      noteTitle="Note"
      noteBody="Body"
      onInsert={onInsert}
      onClose={vi.fn()}
    />,
    services,
  );

  expect(screen.getByRole('dialog', { name: 'Generate image' })).toBeInTheDocument();
  expect(screen.getByLabelText('Image prompt')).toBeInTheDocument();
  expect(screen.getByTestId('image-gen-generate')).toHaveTextContent('Generate');

  await userEvent.click(screen.getByTestId('image-gen-generate'));
  expect(screen.getByTestId('image-gen-error')).toHaveTextContent('Enter a prompt');

  await userEvent.type(screen.getByTestId('image-gen-prompt'), 'cat');
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  expect(await screen.findByTestId('image-gen-preview')).toBeInTheDocument();
  expect(screen.getByTestId('image-gen-status')).toHaveTextContent('Generated 1 image');
  expect(screen.getByTestId('image-gen-confirm')).toHaveTextContent('Use and insert');

  await userEvent.click(screen.getByTestId('image-gen-confirm'));
  expect(onInsert).toHaveBeenCalledWith('![cat](attachments/a.png)');
});

test('English：NoteTools 菜单标签、分组与朗读提示为英文', async () => {
  const services = englishServices();
  renderWithServices(<NoteTools store={fakeStore()} image={fakeImage()} />, services);

  await userEvent.click(screen.getByTestId('note-more'));
  const menu = screen.getByRole('menu', { name: 'More note actions' });
  expect(within(menu).getByText('Note settings')).toBeInTheDocument();
  expect(within(menu).getByText('Generate image')).toBeInTheDocument();
  expect(within(menu).getByTestId('note-speak-full')).toHaveTextContent('Read aloud');
  expect(within(menu).getByTestId('note-speak-selection')).toHaveTextContent('Read selection');
  expect(within(menu).getByTestId('note-speak-selection')).toHaveAttribute(
    'title',
    'Select text in the note to read aloud first',
  );
  expect(
    within(menu)
      .getAllByRole('group')
      .map((group) => group.getAttribute('aria-label')),
  ).toEqual(['Panels', 'Speech']);
});

test('English：命令面板标签、占位符与空态为英文，回车仍执行命令', async () => {
  const services = englishServices();
  const run = vi.fn();
  const onClose = vi.fn();
  renderWithServices(
    <CommandPalette actions={[{ id: 'save', title: 'Save note', run }]} onClose={onClose} />,
    services,
  );

  expect(screen.getByRole('dialog', { name: 'Command palette' })).toBeInTheDocument();
  const input = screen.getByLabelText('Command');
  expect(input).toHaveAttribute('placeholder', 'Type a command or note title');

  await userEvent.type(input, 'zzz');
  expect(screen.getByText('No matching commands.')).toBeInTheDocument();

  await userEvent.clear(input);
  await userEvent.type(input, 'save');
  await userEvent.keyboard('{Enter}');
  expect(run).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalled();
});
