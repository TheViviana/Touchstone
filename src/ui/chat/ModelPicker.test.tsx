import type { AppConfigValues, SettingsService } from '@services';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { ModelPicker } from './ModelPicker';

const config: AppConfigValues = {
  workspace: '/tmp/ws',
  ragUrl: 'http://127.0.0.1:8010',
  llmUrl: 'http://127.0.0.1:8000',
  anythingllmUrl: 'http://127.0.0.1:3001',
  ragWorkspace: 'rag2',
  pdfEngine: 'builtin',
  mineruBin: '',
  mineruTier: 'flash',
  mineruOcrMode: 'auto',
  mineruMode: 'local',
  mineruUploadConsent: false,
  ragToolsDir: '',
  ragPython: 'python3',
  llmModel: '',
  ragEmbedModel: 'bge-m3-mlx-4bit',
  ragChunkMaxChars: 700,
  ragChunkMinChars: 150,
  ragChunkOverlap: 110,
  ragSectionMaxChars: 1400,
};

function settings(overrides: Partial<SettingsService> = {}): SettingsService {
  return {
    llmKeyStatus: async () => 'configured',
    saveLlmKey: async () => undefined,
    clearLlmKey: async () => undefined,
    mineruKeyStatus: async () => 'missing',
    saveMineruKey: async () => undefined,
    clearMineruKey: async () => undefined,
    loadConfig: vi.fn(async () => ({ ...config })),
    saveConfig: vi.fn(async (values) => ({ ...values })),
    listLlmModels: vi.fn(async () => ['Qwen3.5-9B-OptiQ-4bit', 'deepseek-chat']),
    ...overrides,
  };
}

test('模型选择器加载模型列表，选择后回传并保存，自动选项可恢复默认', async () => {
  const service = settings();
  const onChange = vi.fn();
  const view = render(<ModelPicker settings={service} value="" onChange={onChange} />);
  const trigger = screen.getByTestId('chat-model-picker');
  await userEvent.click(trigger);
  expect(await screen.findByText('Qwen3.5-9B-OptiQ-4bit')).toBeInTheDocument();
  expect(screen.getByText('oMLX（本地，推荐）')).toBeInTheDocument();

  await userEvent.click(screen.getAllByTestId('chat-model-option')[1]!);
  expect(onChange).toHaveBeenCalledWith('Qwen3.5-9B-OptiQ-4bit');
  await waitFor(() =>
    expect(service.saveConfig).toHaveBeenCalledWith(
      expect.objectContaining({ llmModel: 'Qwen3.5-9B-OptiQ-4bit' }),
    ),
  );

  view.rerender(
    <ModelPicker settings={service} value="Qwen3.5-9B-OptiQ-4bit" onChange={onChange} />,
  );
  await userEvent.click(trigger);
  await userEvent.click(screen.getAllByTestId('chat-model-option')[0]!);
  expect(onChange).toHaveBeenLastCalledWith('');
});

test('模型加载失败展示原因；无设置服务时触发器禁用；保存失败有提示', async () => {
  const failing = settings({
    listLlmModels: vi.fn(async () => {
      throw new Error('models 404');
    }),
    saveConfig: vi.fn(async () => {
      throw new Error('config denied');
    }),
  });
  const view = render(<ModelPicker settings={failing} value="" onChange={vi.fn()} />);
  await userEvent.click(screen.getByTestId('chat-model-picker'));
  expect(await screen.findByText('models 404')).toBeInTheDocument();
  view.unmount();

  const disabledView = render(<ModelPicker value="" onChange={vi.fn()} />);
  expect(screen.getByTestId('chat-model-picker')).toBeDisabled();
  disabledView.unmount();

  const saveFail = settings({
    saveConfig: vi.fn(async () => {
      throw new Error('config denied');
    }),
  });
  const second = render(<ModelPicker settings={saveFail} value="" onChange={vi.fn()} />);
  await userEvent.click(screen.getByTestId('chat-model-picker'));
  await userEvent.click(screen.getAllByTestId('chat-model-option')[1]!);
  await waitFor(() => expect(second.getByText('config denied')).toBeInTheDocument());
});

test('模型列表获取失败时仍可手动输入模型名并保存', async () => {
  const service = settings({
    listLlmModels: vi.fn(async () => {
      throw new Error('models 404');
    }),
  });
  const onChange = vi.fn();
  render(<ModelPicker settings={service} value="" onChange={onChange} />);
  await userEvent.click(screen.getByTestId('chat-model-picker'));
  await screen.findByText('models 404');
  await userEvent.click(screen.getByTestId('chat-model-manual-toggle'));
  await userEvent.type(screen.getByLabelText('手动输入模型名'), '  manual-model  ');
  await userEvent.click(screen.getByTestId('chat-model-manual-submit'));
  expect(onChange).toHaveBeenCalledWith('manual-model');
  await waitFor(() =>
    expect(service.saveConfig).toHaveBeenCalledWith(
      expect.objectContaining({ llmModel: 'manual-model' }),
    ),
  );
});

test('模型切换器可打开设置并再次选择当前手动模型', async () => {
  const service = settings();
  const onChange = vi.fn();
  const opened = vi.fn();
  window.addEventListener('touchstone:open-settings', opened);
  render(<ModelPicker settings={service} value="manual-model" onChange={onChange} />);
  await userEvent.click(screen.getByTestId('chat-model-picker'));
  const options = await screen.findAllByTestId('chat-model-option');
  const manualOption = options.find((option) =>
    option.textContent?.includes('manual-model（手动指定）'),
  );
  expect(manualOption).toBeDefined();
  await userEvent.click(manualOption!);
  expect(onChange).toHaveBeenCalledWith('manual-model');

  await userEvent.click(screen.getByTestId('chat-model-picker'));
  await userEvent.click(screen.getByLabelText('管理模型'));
  expect(opened).toHaveBeenCalledTimes(1);
  window.removeEventListener('touchstone:open-settings', opened);
});
