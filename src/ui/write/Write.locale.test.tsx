import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { createMemoryGenerationStore, createMemoryPromptPackStore } from '@adapters';
import { defaultPromptPackYaml } from '@kernel';
import { createWritingService } from '@services';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { WritingPanel } from './WritingPanel';

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.locale;
  document.documentElement.lang = '';
});

const packYaml = [
  'id: rewrite',
  'name: 精简改写',
  'description: 保留原意',
  'version: 1',
  'model: packet-model',
  'system: |-',
  '  你是编辑',
  'user_template: |-',
  '  {{instruction}} {{content}}',
].join('\n');

function englishServices() {
  const services = createTestServices();
  services.locale.set('en');
  return services;
}

function setup(
  options: {
    initialPacks?: Record<string, string>;
    content?: string;
    body?: string;
    overrides?: Partial<ReturnType<typeof createWritingService>>;
  } = {},
) {
  const services = englishServices();
  const packs = createMemoryPromptPackStore(options.initialPacks ?? { rewrite: packYaml });
  const generations = createMemoryGenerationStore();
  const generate = vi.fn(async () => ({
    content: options.content ?? '# Revised\n\nShort sentence.',
    model: 'fixture-model',
  }));
  let tick = 100;
  const base = createWritingService({
    packs,
    model: { generate },
    generations,
    clock: { now: () => '2026-12-24T10:00:00.000Z' },
    ids: { next: (prefix) => `${prefix}-ui-en-1` },
    nowMs: () => (tick += 400),
  });
  const service = { ...base, ...options.overrides };
  const onAccept = vi.fn();
  const onClose = vi.fn();
  const onNotice = vi.fn();
  const render = (ui: ReactElement) => renderWithServices(ui, services);
  const view = render(
    <WritingPanel
      service={service}
      noteId="n1"
      body={options.body ?? '# Original\n\nLong sentence.'}
      onAccept={onAccept}
      onClose={onClose}
      onNotice={onNotice}
    />,
  );
  return { ...view, services, onAccept, onClose, onNotice, generate };
}

test('WritingPanel 英文下按钮、校验状态、差异预览与接受写入交互正常', async () => {
  const { onAccept, onClose, onNotice } = setup();
  const textarea = screen.getByLabelText('Prompt pack YAML');
  await waitFor(() => expect(textarea).toHaveValue(packYaml));
  expect(screen.getByTestId('pack-validation')).toHaveTextContent(
    'Validation passed: 精简改写 (v1)',
  );

  await userEvent.type(screen.getByLabelText('Writing instructions'), 'shorter');
  await userEvent.click(screen.getByRole('button', { name: 'Generate rewrite' }));
  const proposal = await screen.findByTestId('writing-proposal');
  expect(proposal).toBeInTheDocument();
  const meta = screen.getByTestId('writing-meta');
  expect(meta).toHaveTextContent('Model: fixture-model');
  expect(meta).toHaveTextContent('Prompt hash:');
  expect(meta).toHaveTextContent('Duration: 400 ms');
  expect(meta).toHaveTextContent(/Token estimate: \d+/);
  expect(screen.getByTestId('writing-diff-stats')).toHaveTextContent('+2 / -2');
  expect(screen.getByText('Diff preview')).toBeInTheDocument();
  expect(onNotice).toHaveBeenCalledWith(
    'Generation complete. Review the diff preview before deciding whether to write it.',
  );

  await userEvent.click(screen.getByRole('button', { name: 'Accept and write' }));
  expect(onAccept).toHaveBeenCalledWith('# Revised\n\nShort sentence.');
  expect(screen.queryByTestId('writing-proposal')).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Close writing panel' }));
  expect(onClose).toHaveBeenCalled();
});

test('WritingPanel 英文空工作区显示默认模板与已保存状态，非法 YAML 禁用保存', async () => {
  const { onNotice } = setup({ initialPacks: {}, body: '   ' });
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Save prompt pack' })).toBeEnabled(),
  );
  expect(screen.getByLabelText('Select prompt pack')).toBeDisabled();
  expect(
    screen.getByRole('option', { name: 'Default template (created on save)' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Generate rewrite' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Generate rewrite' })).toHaveAttribute(
    'title',
    'The note body is empty; cannot generate',
  );

  const textarea = screen.getByLabelText('Prompt pack YAML');
  fireEvent.change(textarea, { target: { value: 'id: Bad' } });
  expect(screen.getByRole('button', { name: 'Save prompt pack' })).toBeDisabled();

  fireEvent.change(textarea, {
    target: {
      value: [
        'id: polish',
        'name: 润色',
        'description: polish text',
        'version: 2',
        'system: edit',
        'user_template: rewrite {{content}}',
      ].join('\n'),
    },
  });
  expect(screen.getByTestId('pack-validation')).toHaveTextContent('Validation passed: 润色 (v2)');
  await userEvent.click(screen.getByRole('button', { name: 'Save prompt pack' }));
  await waitFor(() =>
    expect(screen.getByTestId('pack-validation')).toHaveTextContent(
      'Validation passed: 润色 (v2) · Saved',
    ),
  );
  expect(screen.getByLabelText('Select prompt pack')).toHaveValue('polish');
  expect(onNotice).toHaveBeenCalledWith('Prompt pack saved');
});

test('WritingPanel 英文下无差异提示、放弃建议与缺失提示词包状态', async () => {
  const body = '# Original\n\nSame sentence.';
  const unchanged = setup({ content: body, body });
  await waitFor(() => expect(screen.getByLabelText('Prompt pack YAML')).toHaveValue(packYaml));
  await userEvent.click(screen.getByRole('button', { name: 'Generate rewrite' }));
  await screen.findByTestId('writing-diff-empty');
  expect(screen.getByTestId('writing-diff-empty')).toHaveTextContent(
    'The rewrite is identical to the original',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Discard suggestion' }));
  expect(screen.queryByTestId('writing-proposal')).not.toBeInTheDocument();
  expect(unchanged.onAccept).not.toHaveBeenCalled();
  unchanged.unmount();

  setup({
    overrides: {
      listPacks: async () => [
        { id: 'gone', name: 'gone', description: '', version: 1, valid: true },
      ],
      loadPack: async () => null,
    },
  });
  await waitFor(() =>
    expect(screen.getByTestId('writing-error')).toHaveTextContent('Prompt pack not found: gone'),
  );
});

test('WritingPanel 英文下错误展示本地化兜底且原始信息进入详情', async () => {
  setup({
    overrides: {
      generate: async () => {
        throw new Error('oMLX offline');
      },
    },
  });
  await waitFor(() => expect(screen.getByLabelText('Prompt pack YAML')).toHaveValue(packYaml));
  await userEvent.click(screen.getByRole('button', { name: 'Generate rewrite' }));
  const banner = await screen.findByTestId('writing-error');
  expect(banner).toHaveTextContent('Failed to generate a rewrite. Please try again.');
  expect(banner).toHaveTextContent('oMLX offline');
});

test('WritingPanel 默认提示词包随语言切换，用户改过的 YAML 不被覆盖', async () => {
  const { services } = setup({ initialPacks: {}, body: '   ' });
  const textarea = screen.getByLabelText('Prompt pack YAML');
  await waitFor(() => expect(textarea).toHaveValue(defaultPromptPackYaml('en')));
  act(() => services.locale.set('zh-Hant'));
  await waitFor(() => expect(textarea).toHaveValue(defaultPromptPackYaml('zh-Hant')));
  act(() => services.locale.set('zh-Hans'));
  await waitFor(() => expect(textarea).toHaveValue(defaultPromptPackYaml('zh-Hans')));

  fireEvent.change(textarea, { target: { value: packYaml } });
  act(() => services.locale.set('en'));
  expect(textarea).toHaveValue(packYaml);
});
