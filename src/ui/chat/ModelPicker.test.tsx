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
  imageEngine: 'builtin',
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
  ragEngine: 'builtin',
  ragTopn: 8,
  ragPool: 40,
  ragMinScore: 0,
  ragRerank: false,
  ragRerankModel: 'bge-reranker-v2-m3',
  ragCrossLingual: false,
  ragContextual: 'off',
  privacyRedact: false,
  assistantMemory: 'keyword',
  ragSelfCheck: 'off',
  agentTools: false,
  imageUrl: '',
  imageModel: '',
  imageSize: '1024x1024',
  imageCount: 1,
  imageTimeoutMs: 120000,
  ttsUrl: '',
  ttsModel: '',
  ttsVoice: 'alloy',
  ttsSpeed: 1,
  ttsFormat: 'mp3',
  sttUrl: '',
  sttModel: '',
  routeChatModel: '',
  routeWritingModel: '',
  routeTranslateModel: '',
};

function settings(overrides: Partial<SettingsService> = {}): SettingsService {
  return {
    llmKeyStatus: async () => 'configured',
    saveLlmKey: async () => undefined,
    clearLlmKey: async () => undefined,
    mineruKeyStatus: async () => 'missing',
    saveMineruKey: async () => undefined,
    clearMineruKey: async () => undefined,
    imageKeyStatus: async () => 'missing' as const,
    saveImageKey: async () => undefined,
    clearImageKey: async () => undefined,
    ttsKeyStatus: async () => 'missing' as const,
    saveTtsKey: async () => undefined,
    clearTtsKey: async () => undefined,
    sttKeyStatus: async () => 'missing' as const,
    saveSttKey: async () => undefined,
    clearSttKey: async () => undefined,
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

test('模型列表获取失败时显示具体原因，不提供手动输入兜底，重新检测可恢复', async () => {
  let fail = true;
  const listLlmModels = vi.fn(async (): Promise<string[]> => {
    if (fail) throw new Error('models 404');
    return ['Qwen3.5-9B-OptiQ-4bit'];
  });
  const service = settings({ listLlmModels });
  const onChange = vi.fn();
  render(<ModelPicker settings={service} value="" onChange={onChange} />);
  await userEvent.click(screen.getByTestId('chat-model-picker'));
  expect(await screen.findByText('models 404')).toBeInTheDocument();
  expect(screen.queryByTestId('chat-model-manual-toggle')).toBeNull();
  expect(screen.queryByLabelText('手动输入模型名')).toBeNull();
  fail = false;
  await userEvent.click(screen.getByTestId('chat-model-redetect'));
  expect(await screen.findByText('Qwen3.5-9B-OptiQ-4bit')).toBeInTheDocument();
  expect(onChange).not.toHaveBeenCalled();
});

test('模型切换器可打开设置并再次选择当前已保存模型；路由模型显示为当前生效', async () => {
  const service = settings();
  const onChange = vi.fn();
  const opened = vi.fn();
  window.addEventListener('touchstone:open-settings', opened);
  render(<ModelPicker settings={service} value="manual-model" onChange={onChange} />);
  await userEvent.click(screen.getByTestId('chat-model-picker'));
  const options = await screen.findAllByTestId('chat-model-option');
  const savedOption = options.find((option) =>
    option.textContent?.includes('manual-model（已保存选择）'),
  );
  expect(savedOption).toBeDefined();
  await userEvent.click(savedOption!);
  expect(onChange).toHaveBeenCalledWith('manual-model');

  await userEvent.click(screen.getByTestId('chat-model-picker'));
  await userEvent.click(screen.getByLabelText('管理模型'));
  expect(opened).toHaveBeenCalledTimes(1);
  window.removeEventListener('touchstone:open-settings', opened);
});

test('对话未单独选模型时显示模型路由指定的模型', async () => {
  render(
    <ModelPicker settings={settings()} value="" routedModel="route-chat" onChange={vi.fn()} />,
  );
  expect(screen.getByTestId('chat-model-picker')).toHaveAttribute(
    'aria-label',
    '对话模型：route-chat',
  );
  expect(screen.getByText('route-chat · 路由')).toBeInTheDocument();
});

test('既选过页内模型又配了路由时，触发器显示路由模型并说明优先级', async () => {
  render(
    <ModelPicker
      settings={settings()}
      value="manual-model"
      routedModel="route-chat"
      onChange={vi.fn()}
    />,
  );
  const trigger = screen.getByTestId('chat-model-picker');
  expect(trigger).toHaveAttribute('aria-label', '对话模型：route-chat');
  expect(screen.getByText('route-chat · 路由')).toBeInTheDocument();
  expect(screen.queryByText('manual-model')).not.toBeInTheDocument();

  await userEvent.click(trigger);
  expect(await screen.findByTestId('chat-model-route-hint')).toHaveTextContent('优先于此处选择');
});

test('重新打开模型菜单会重新探测，服务恢复后显示模型列表', async () => {
  const listLlmModels = vi
    .fn(async (): Promise<string[]> => ['Qwen3.5-9B-OptiQ-4bit'])
    .mockRejectedValueOnce(new Error('models 507'));
  const service = settings({ listLlmModels });
  render(<ModelPicker settings={service} value="" onChange={vi.fn()} />);
  expect(await screen.findByText('models 507')).toBeInTheDocument();
  await userEvent.click(screen.getByTestId('chat-model-picker'));
  expect(await screen.findByText('Qwen3.5-9B-OptiQ-4bit')).toBeInTheDocument();
  expect(listLlmModels).toHaveBeenCalledTimes(2);
});
