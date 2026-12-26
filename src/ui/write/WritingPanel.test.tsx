import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { expect, test, vi } from 'vitest';
import { createMemoryGenerationStore, createMemoryPromptPackStore } from '@adapters';
import { contentHashOf } from '@kernel';
import { createWritingService } from '@services';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { WritingPanel } from './WritingPanel';

const services = createTestServices();
const { memoryStore, promptLibrary, skillLibrary } = services.assistant;
const render = (ui: ReactElement) => renderWithServices(ui, services);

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

const revised = '# 改写后的标题\n\n简短句子。';

function setup(
  options: {
    initialPacks?: Record<string, string>;
    content?: string;
    model?: string;
    body?: string;
    overrides?: Partial<ReturnType<typeof createWritingService>>;
  } = {},
) {
  const packs = createMemoryPromptPackStore(options.initialPacks ?? { rewrite: packYaml });
  const generations = createMemoryGenerationStore();
  const generate = vi.fn(async () => ({
    content: options.content ?? revised,
    model: options.model ?? 'fixture-model',
  }));
  let tick = 100;
  const base = createWritingService({
    packs,
    model: { generate },
    generations,
    clock: { now: () => '2026-12-24T10:00:00.000Z' },
    ids: { next: (prefix) => `${prefix}-ui-1` },
    nowMs: () => (tick += 400),
  });
  const service = { ...base, ...options.overrides };
  const onAccept = vi.fn();
  const onClose = vi.fn();
  const onNotice = vi.fn();
  const view = render(
    <WritingPanel
      service={service}
      noteId="n1"
      body={options.body ?? '# 原文\n\n冗长的原句。'}
      onAccept={onAccept}
      onClose={onClose}
      onNotice={onNotice}
    />,
  );
  return { ...view, packs, generations, generate, service, onAccept, onClose, onNotice };
}

test('编辑校验提示词包，生成先展示差异与记录元信息，接受后才写入', async () => {
  const { onAccept, onClose, onNotice, packs, generations } = setup();
  const textarea = screen.getByLabelText('提示词包 YAML');
  await waitFor(() => expect(textarea).toHaveValue(packYaml));
  expect(screen.getByTestId('pack-validation')).toHaveTextContent('校验通过：精简改写（v1）');

  await userEvent.type(screen.getByLabelText('写作要求'), '更短');
  await userEvent.click(screen.getByRole('button', { name: '生成改写' }));

  const proposal = await screen.findByTestId('writing-proposal');
  expect(proposal).toBeInTheDocument();
  expect(onAccept).not.toHaveBeenCalled();
  const meta = screen.getByTestId('writing-meta');
  const promptText = `你是编辑\n\n更短 # 原文\n\n冗长的原句。`;
  expect(meta).toHaveTextContent('模型：fixture-model');
  expect(meta).toHaveTextContent(await contentHashOf(promptText));
  expect(meta).toHaveTextContent('耗时：400 ms');
  expect(meta).toHaveTextContent(/token 估算：\d+/);
  expect(screen.getByTestId('writing-diff-stats')).toHaveTextContent('+2 / -2');
  expect(screen.getByTestId('writing-diff')).toHaveTextContent('简短句子。');
  expect(onNotice).toHaveBeenCalledWith('生成完成：请查看差异预览后决定是否写入');

  await userEvent.click(screen.getByRole('button', { name: '接受写入' }));
  expect(onAccept).toHaveBeenCalledWith(revised);
  expect(screen.queryByTestId('writing-proposal')).not.toBeInTheDocument();
  expect(packs).toBeDefined();
  expect(generations).toBeDefined();

  await userEvent.click(screen.getByRole('button', { name: '关闭写作面板' }));
  expect(onClose).toHaveBeenCalled();
});

test('结果与原文一致时展示无差异提示，放弃建议不写入', async () => {
  const body = '# 原文\n\n原句。';
  const { onAccept } = setup({ content: body, body });
  await waitFor(() => expect(screen.getByLabelText('提示词包 YAML')).toHaveValue(packYaml));
  await userEvent.click(screen.getByRole('button', { name: '生成改写' }));
  await screen.findByTestId('writing-diff-empty');
  expect(screen.getByTestId('writing-diff-empty')).toHaveTextContent('改写结果与原文一致');
  await userEvent.click(screen.getByRole('button', { name: '放弃建议' }));
  expect(screen.queryByTestId('writing-proposal')).not.toBeInTheDocument();
  expect(onAccept).not.toHaveBeenCalled();
});

test('空工作区显示默认模板；非法 YAML 禁用保存，修正保存后成为当前提示词包', async () => {
  const { onNotice } = setup({ initialPacks: {} });
  await waitFor(() => expect(screen.getByRole('button', { name: '保存提示词包' })).toBeEnabled());
  expect(screen.getByLabelText('选择提示词包')).toBeDisabled();
  expect(screen.getByRole('button', { name: '生成改写' })).toBeDisabled();
  const textarea = screen.getByLabelText('提示词包 YAML');
  expect((textarea as HTMLTextAreaElement).value).toContain('id: rewrite');

  fireEvent.change(textarea, { target: { value: 'id: Bad' } });
  expect(screen.getByTestId('pack-validation')).toHaveTextContent('id 只能包含');
  expect(screen.getByRole('button', { name: '保存提示词包' })).toBeDisabled();

  fireEvent.change(textarea, {
    target: {
      value: [
        'id: polish',
        'name: 润色',
        'description: 修正表达',
        'version: 2',
        'system: 编辑',
        'user_template: 改 {{content}}',
      ].join('\n'),
    },
  });
  expect(screen.getByTestId('pack-validation')).toHaveTextContent('校验通过：润色（v2）');
  await userEvent.click(screen.getByRole('button', { name: '保存提示词包' }));
  await waitFor(() => expect(screen.getByTestId('pack-validation')).toHaveTextContent('已保存'));
  expect(screen.getByLabelText('选择提示词包')).toHaveValue('polish');
  expect(onNotice).toHaveBeenCalledWith('提示词包已保存');
  expect(screen.getByRole('button', { name: '生成改写' })).toBeEnabled();
});

test('切换提示词包会加载对应 YAML；正文为空时禁用生成', async () => {
  const other = packYaml.replace('id: rewrite', 'id: other').replace('精简改写', '另一版');
  setup({ initialPacks: { rewrite: packYaml, other }, body: '   ' });
  const select = screen.getByLabelText('选择提示词包');
  await waitFor(() => expect(select).toBeEnabled());
  await userEvent.selectOptions(select, 'other');
  await waitFor(() =>
    expect((screen.getByLabelText('提示词包 YAML') as HTMLTextAreaElement).value).toContain(
      'id: other',
    ),
  );
  const button = screen.getByRole('button', { name: '生成改写' });
  expect(button).toBeDisabled();
  expect(button).toHaveAttribute('title', '正文为空，无法生成');
});

test('提示词包不存在、读取/列出/保存/生成失败都显示可读错误', async () => {
  const missing = setup({
    overrides: {
      listPacks: async () => [
        { id: 'gone', name: 'gone', description: '缺失', version: 1, valid: true },
      ],
      loadPack: async () => null,
    },
  });
  await waitFor(() =>
    expect(screen.getByTestId('writing-error')).toHaveTextContent('提示词包不存在：gone'),
  );
  missing.unmount();

  const listFail = setup({
    overrides: {
      listPacks: async () => {
        throw new Error('列表读取失败');
      },
    },
  });
  await waitFor(() =>
    expect(screen.getByTestId('writing-error')).toHaveTextContent('列表读取失败'),
  );
  listFail.unmount();

  const loadFail = setup({
    overrides: {
      listPacks: async () => [
        { id: 'rewrite', name: '精简改写', description: '', version: 1, valid: true },
      ],
      loadPack: async () => {
        throw new Error('读取失败');
      },
    },
  });
  await waitFor(() => expect(screen.getByTestId('writing-error')).toHaveTextContent('读取失败'));
  loadFail.unmount();

  const saveFail = setup({
    overrides: {
      savePack: async () => {
        throw new Error('磁盘不可写');
      },
    },
  });
  await waitFor(() => expect(screen.getByLabelText('提示词包 YAML')).toHaveValue(packYaml));
  await userEvent.click(screen.getByRole('button', { name: '保存提示词包' }));
  await waitFor(() => expect(screen.getByTestId('writing-error')).toHaveTextContent('磁盘不可写'));
  saveFail.unmount();

  const generateFail = setup({
    overrides: {
      generate: async () => {
        throw new Error('oMLX 暂不可用');
      },
    },
  });
  await waitFor(() => expect(screen.getByLabelText('提示词包 YAML')).toHaveValue(packYaml));
  await userEvent.click(screen.getByRole('button', { name: '生成改写' }));
  await waitFor(() =>
    expect(screen.getByTestId('writing-error')).toHaveTextContent('oMLX 暂不可用'),
  );
  expect(screen.queryByTestId('writing-proposal')).not.toBeInTheDocument();
  generateFail.unmount();
});

test('保存后刷新列表失败只保留错误提示，不丢失已保存 YAML', async () => {
  let calls = 0;
  setup({
    overrides: {
      listPacks: async () => {
        calls += 1;
        if (calls > 1) throw new Error('刷新失败');
        return [{ id: 'rewrite', name: '精简改写', description: '', version: 1, valid: true }];
      },
    },
  });
  await waitFor(() => expect(screen.getByLabelText('提示词包 YAML')).toHaveValue(packYaml));
  await userEvent.click(screen.getByRole('button', { name: '保存提示词包' }));
  await waitFor(() => expect(screen.getByTestId('writing-error')).toHaveTextContent('刷新失败'));
  expect((screen.getByLabelText('提示词包 YAML') as HTMLTextAreaElement).value).toContain(
    'id: rewrite',
  );
});

test('切换提示词包时读取缺失或抛错会显示错误，不影响已有 YAML', async () => {
  const other = packYaml.replace('id: rewrite', 'id: other').replace('精简改写', '另一版');
  const missing = setup({
    initialPacks: { rewrite: packYaml, other },
    overrides: {
      listPacks: async () => [
        { id: 'other', name: '另一版', description: '', version: 1, valid: true },
        { id: 'rewrite', name: '精简改写', description: '', version: 1, valid: true },
      ],
      loadPack: vi.fn(async (id: string) => (id === 'rewrite' ? packYaml : null)),
    },
  });
  const select = screen.getByLabelText('选择提示词包');
  await waitFor(() => expect(select).toBeEnabled());
  await userEvent.selectOptions(select, 'other');
  await waitFor(() =>
    expect(screen.getByTestId('writing-error')).toHaveTextContent('提示词包不存在：other'),
  );
  missing.unmount();

  const failing = setup({
    initialPacks: { rewrite: packYaml, other },
    overrides: {
      listPacks: async () => [
        { id: 'other', name: '另一版', description: '', version: 1, valid: true },
        { id: 'rewrite', name: '精简改写', description: '', version: 1, valid: true },
      ],
      loadPack: vi.fn(async (id: string) => {
        if (id === 'rewrite') return packYaml;
        throw new Error('读取另一版失败');
      }),
    },
  });
  await waitFor(() => expect(screen.getByLabelText('选择提示词包')).toBeEnabled());
  await userEvent.selectOptions(screen.getByLabelText('选择提示词包'), 'other');
  await waitFor(() =>
    expect(screen.getByTestId('writing-error')).toHaveTextContent('读取另一版失败'),
  );
  failing.unmount();
});

test('生成时把本次提示词、技能与长期回忆附加到系统消息', async () => {
  window.localStorage.clear();
  const prompt = promptLibrary.save('editor', { name: '保事实', content: '保留全部数字与引用' });
  const skill = skillLibrary.save({ name: '排版规范', content: '段落之间空一行' });
  memoryStore.collect('editor', '我喜欢简洁的书面语');
  const { generate } = setup();
  await waitFor(() => expect(screen.getByLabelText('提示词包 YAML')).toHaveValue(packYaml));
  await userEvent.selectOptions(screen.getByTestId('assistant-prompt-select'), prompt.id);
  await userEvent.selectOptions(screen.getByTestId('assistant-skill-select'), skill.id);
  await userEvent.click(screen.getByRole('button', { name: '生成改写' }));
  await screen.findByTestId('writing-proposal');
  const calls = generate.mock.calls as unknown as Array<[{ system: string; user: string }]>;
  const system = calls[0]?.[0]?.system ?? '';
  expect(system).toContain('保留全部数字与引用');
  expect(system).toContain('技能「排版规范」');
  expect(system).toContain('段落之间空一行');
  expect(system).toContain('我喜欢简洁的书面语');
  window.localStorage.clear();
});

test('写作结果带思考过程时折叠展示且不写入提案正文', async () => {
  const packs = createMemoryPromptPackStore({ rewrite: packYaml });
  const generations = createMemoryGenerationStore();
  const service = createWritingService({
    packs,
    model: {
      generate: vi.fn(async () => ({
        content: revised,
        model: 'reasoner',
        reasoning: '先概括再改写',
      })),
    },
    generations,
    clock: { now: () => '2026-12-24T10:00:00.000Z' },
    ids: { next: (prefix) => `${prefix}-ui-2` },
  });
  const onAccept = vi.fn();
  render(
    <WritingPanel service={service} noteId="n1" body={'# 原文\n\n原句。'} onAccept={onAccept} />,
  );
  await waitFor(() => expect(screen.getByLabelText('提示词包 YAML')).toHaveValue(packYaml));
  await userEvent.click(screen.getByRole('button', { name: '生成改写' }));
  const fold = await screen.findByTestId('writing-reasoning');
  expect(fold).toHaveTextContent('思考过程');
  expect(fold).toHaveTextContent('先概括再改写');
  await userEvent.click(screen.getByRole('button', { name: '接受写入' }));
  expect(onAccept).toHaveBeenCalledWith(revised);
});
