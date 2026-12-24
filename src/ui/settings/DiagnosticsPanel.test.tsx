import type { AppConfigValues, DiagnosticsService, SettingsService } from '@services';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { DiagnosticsPanel } from './DiagnosticsPanel';

test('诊断面板展示未知漂移、禁用模块与重建跳过清单', async () => {
  const diagnostics: DiagnosticsService = {
    snapshot: vi.fn(async () => ({
      services: [
        { id: 'rag' as const, name: 'RAG2 桥', status: 'warn' as const, detail: '索引漂移' },
        { id: 'llm' as const, name: 'oMLX', status: 'ok' as const, detail: '可用' },
        { id: 'mineru' as const, name: 'MinerU', status: 'off' as const, detail: '未启用' },
      ],
      index: { chunks: null, drift: null, detail: '桥不可达，漂移未知' },
      workspacePath: '/tmp/ws',
      logsPath: '/tmp/ws/.touchstone/jobs',
      modules: [
        {
          id: 'builtin-pdf',
          kind: 'importer' as const,
          name: '内置 PDF',
          entry: 'pdf',
          enabled: true,
        },
        {
          id: 'clean-mineru',
          kind: 'cleaner' as const,
          name: '清洗器',
          entry: 'clean',
          enabled: false,
        },
      ],
      checkedAt: '2026-12-24T12:00:00+08:00',
    })),
    rebuildDatabase: vi.fn(async () => ({
      notes: 2,
      versions: 3,
      skipped: [{ path: 'library/bad.md', reason: 'frontmatter 缺 id' }],
    })),
  };
  render(<DiagnosticsPanel diagnostics={diagnostics} />);

  expect(await screen.findByText('RAG2 桥：异常 · 索引漂移')).toBeInTheDocument();
  expect(screen.getByTestId('diagnostics-index')).toHaveTextContent('索引漂移：未知');
  expect(screen.getByTestId('diagnostics-index')).toHaveTextContent('桥不可达，漂移未知');
  expect(screen.getByTestId('module-list')).toHaveTextContent('内置 PDF（导入器）· 启用');
  expect(screen.getByTestId('module-list')).toHaveTextContent('清洗器（清洗器）· 禁用：未知原因');

  await userEvent.click(screen.getByTestId('rebuild-db'));
  expect(await screen.findByTestId('rebuild-result')).toHaveTextContent('已重建 2 篇笔记');
  expect(screen.getByTestId('rebuild-skipped')).toHaveTextContent(
    'library/bad.md：frontmatter 缺 id',
  );
});

test('诊断面板检测与重建失败给出错误，刷新可重试', async () => {
  const snapshot = vi
    .fn()
    .mockRejectedValueOnce('桥未启动')
    .mockResolvedValue({
      services: [],
      index: { chunks: 0, drift: false, detail: '空索引' },
      workspacePath: '/tmp/ws',
      logsPath: '/tmp/ws/.touchstone/jobs',
      modules: [],
      checkedAt: '2026-12-24T12:00:00+08:00',
    });
  const diagnostics: DiagnosticsService = {
    snapshot,
    rebuildDatabase: vi.fn(async () => {
      throw new Error('磁盘只读');
    }),
  };
  render(<DiagnosticsPanel diagnostics={diagnostics} />);

  expect(await screen.findByTestId('diagnostics-error')).toHaveTextContent(
    '状态检测失败：桥未启动',
  );
  await userEvent.click(screen.getByTestId('diagnostics-refresh'));
  await waitFor(() => expect(screen.queryByTestId('diagnostics-error')).not.toBeInTheDocument());
  expect(screen.getByTestId('diagnostics-index')).toHaveTextContent('无漂移');

  await userEvent.click(screen.getByTestId('rebuild-db'));
  expect(await screen.findByTestId('rebuild-error')).toHaveTextContent('重建失败：磁盘只读');
});

import { SettingsButton } from '../shell/SettingsButton';

const EXTRA_CONFIG: AppConfigValues = {
  workspace: '/tmp/ws',
  ragUrl: 'http://127.0.0.1:8010',
  llmUrl: 'http://127.0.0.1:8000',
  anythingllmUrl: 'http://127.0.0.1:3001',
  ragWorkspace: 'rag2',
  pdfEngine: 'builtin',
  mineruBin: '',
  mineruTier: 'standard',
  mineruOcrMode: 'ocr',
  mineruMode: 'local',
  mineruUploadConsent: false,
  ragToolsDir: '',
  ragPython: 'python3',
  llmModel: '',
  ragEmbedModel: 'bge-m3-mlx-4bit',
  ragChunkMaxChars: 700,
  ragChunkMinChars: 150,
  ragChunkOverlap: 110,
  ragSectionMaxChars: 1800,
};

function extraFakeSettings(
  options: {
    config?: Partial<AppConfigValues>;
    models?: string[];
    modelsError?: string;
  } = {},
): SettingsService {
  const loaded: AppConfigValues = { ...EXTRA_CONFIG, ...options.config };
  return {
    llmKeyStatus: vi.fn(async () => 'missing' as const),
    saveLlmKey: vi.fn(async () => undefined),
    clearLlmKey: vi.fn(async () => undefined),
    mineruKeyStatus: vi.fn(async () => 'missing' as const),
    saveMineruKey: vi.fn(async () => undefined),
    clearMineruKey: vi.fn(async () => undefined),
    loadConfig: vi.fn(async () => ({ ...loaded })),
    saveConfig: vi.fn(async (values) => ({ ...values })),
    listLlmModels: vi.fn(async () => {
      if (options.modelsError) throw new Error(options.modelsError);
      return options.models ?? ['中文主力MoE-日常对话/Agent', 'embed-model'];
    }),
  };
}

test('模型提供商与模型：自动发现问题并按推荐默认选中，可手动切换后保存；失败给出提示', async () => {
  const settings = extraFakeSettings({ models: ['中文主力MoE-日常对话/Agent', 'embed-model'] });
  render(<SettingsButton settings={settings} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await userEvent.click(screen.getByTestId('settings-nav-models'));

  expect(await screen.findByLabelText('模型提供商')).toHaveValue('omlx');
  const modelSelect = screen.getByLabelText('模型');
  await userEvent.click(screen.getByTestId('omlx-fetch-models'));
  expect(await screen.findByTestId('omlx-models-message')).toHaveTextContent(
    '可用模型：中文主力MoE-日常对话/Agent；默认已选 中文主力MoE-日常对话/Agent',
  );
  await waitFor(() => expect(modelSelect).toHaveValue('中文主力MoE-日常对话/Agent'));
  await userEvent.selectOptions(modelSelect, 'embed-model');
  await userEvent.click(screen.getByRole('button', { name: '保存模型配置' }));
  await waitFor(() =>
    expect(settings.saveConfig).toHaveBeenCalledWith(
      expect.objectContaining({ llmModel: 'embed-model' }),
    ),
  );

  const failing = extraFakeSettings({ modelsError: 'oMLX 返回 404' });
  cleanup();
  render(<SettingsButton settings={failing} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await userEvent.click(screen.getByTestId('settings-nav-models'));
  await userEvent.click(await screen.findByTestId('omlx-fetch-models'));
  expect(await screen.findByTestId('omlx-models-message')).toHaveTextContent(
    '获取模型失败：oMLX 返回 404',
  );
});

test('模型设置支持手动填写模型名并随保存写入配置', async () => {
  const settings = extraFakeSettings();
  render(<SettingsButton settings={settings} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await userEvent.click(screen.getByTestId('settings-nav-models'));

  const manual = await screen.findByTestId('model-manual-input');
  await userEvent.clear(manual);
  await userEvent.type(manual, 'manual-chat-model');
  expect(screen.getByLabelText('模型')).toHaveValue('manual-chat-model');
  await userEvent.click(screen.getByRole('button', { name: '保存模型配置' }));
  await waitFor(() =>
    expect(settings.saveConfig).toHaveBeenCalledWith(
      expect.objectContaining({ llmModel: 'manual-chat-model' }),
    ),
  );
});

test('AnythingLLM 兼容索引参数：默认推荐值、恢复默认并保存', async () => {
  const settings = extraFakeSettings({
    config: { ragEmbedModel: 'custom-model', ragChunkMaxChars: 900 },
  });
  render(<SettingsButton settings={settings} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await userEvent.click(screen.getByTestId('settings-nav-rag'));

  expect(await screen.findByLabelText('RAG 嵌入模型')).toHaveValue('custom-model');
  expect(screen.getByLabelText('切块最大字符数')).toHaveValue(900);
  await userEvent.click(screen.getByTestId('rag-reset-defaults'));
  expect(screen.getByLabelText('RAG 嵌入模型')).toHaveValue('bge-m3-mlx-4bit');
  expect(screen.getByLabelText('切块最大字符数')).toHaveValue(700);
  expect(screen.getByLabelText('切块最小字符数')).toHaveValue(150);
  expect(screen.getByLabelText('切块重叠字符数')).toHaveValue(110);
  expect(screen.getByLabelText('分段最大字符数')).toHaveValue(1800);

  const directoryTag = screen.getByLabelText('目录自动标签');
  expect(directoryTag).toHaveValue('leaf');
  await userEvent.selectOptions(directoryTag, 'full');
  expect(window.localStorage.getItem('touchstone.rag.directoryTagMode')).toBe('full');
  expect(directoryTag).toHaveValue('full');
  await userEvent.selectOptions(directoryTag, 'leaf');
  expect(window.localStorage.getItem('touchstone.rag.directoryTagMode')).toBe('leaf');

  const embed = screen.getByLabelText('RAG 嵌入模型');
  await userEvent.clear(embed);
  await userEvent.type(embed, 'bge-m3');
  const max = screen.getByLabelText('切块最大字符数');
  await userEvent.clear(max);
  await userEvent.type(max, '720');
  const min = screen.getByLabelText('切块最小字符数');
  await userEvent.clear(min);
  await userEvent.type(min, '160');
  const overlap = screen.getByLabelText('切块重叠字符数');
  await userEvent.clear(overlap);
  await userEvent.type(overlap, '120');
  const section = screen.getByLabelText('分段最大字符数');
  await userEvent.clear(section);
  await userEvent.type(section, '2000');
  await userEvent.click(screen.getByRole('button', { name: '保存索引配置' }));
  expect(await screen.findByText(/配置已保存到 config\.toml/)).toBeInTheDocument();
  expect(settings.saveConfig).toHaveBeenCalledWith(
    expect.objectContaining({
      ragEmbedModel: 'bge-m3',
      ragChunkMaxChars: 720,
      ragChunkMinChars: 160,
      ragChunkOverlap: 120,
      ragSectionMaxChars: 2000,
    }),
  );
});

test('模型提供商可切换为 API 并自动填充地址；对话生成参数可修改保存与恢复默认', async () => {
  window.localStorage.clear();
  const settings = extraFakeSettings();
  render(<SettingsButton settings={settings} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await userEvent.click(screen.getByTestId('settings-nav-models'));

  const provider = await screen.findByLabelText('模型提供商');
  await userEvent.selectOptions(provider, 'deepseek');
  expect(screen.getByLabelText('模型服务地址')).toHaveValue('https://api.deepseek.com');
  expect(screen.getByTestId('llm-key-status')).toHaveTextContent('DeepSeek API API Key');

  const temp = screen.getByLabelText('对话温度');
  await userEvent.clear(temp);
  await userEvent.type(temp, '0.8');
  const maxTokens = screen.getByLabelText('最大输出 tokens');
  await userEvent.clear(maxTokens);
  await userEvent.type(maxTokens, '2048');
  const topK = screen.getByLabelText('检索召回条数');
  await userEvent.clear(topK);
  await userEvent.type(topK, '12');
  const threshold = screen.getByLabelText('检索相似度阈值');
  await userEvent.clear(threshold);
  await userEvent.type(threshold, '0.4');
  const history = screen.getByLabelText('对话历史轮数');
  await userEvent.clear(history);
  await userEvent.type(history, '10');
  const prompt = screen.getByLabelText('系统提示词');
  await userEvent.type(prompt, '先给结论');
  const refusal = screen.getByLabelText('拒答文案');
  await userEvent.clear(refusal);
  await userEvent.type(refusal, '资料不足');
  await userEvent.click(screen.getByTestId('chat-prefs-save'));
  expect(
    JSON.parse(window.localStorage.getItem('touchstone.chat.preferences') ?? '{}'),
  ).toMatchObject({
    temperature: 0.8,
    maxTokens: 2048,
    topK: 12,
    similarityThreshold: 0.4,
    historyTurns: 10,
    systemPrompt: '先给结论',
    refusalResponse: '资料不足',
  });

  await userEvent.click(screen.getByRole('radio', { name: /联网翻译/ }));
  await userEvent.selectOptions(screen.getByLabelText('目标语言'), '日文');
  expect(
    JSON.parse(window.localStorage.getItem('touchstone.translate.settings.v1') ?? '{}'),
  ).toMatchObject({ mode: 'online', targetLang: '日文' });

  await userEvent.click(screen.getByTestId('chat-prefs-reset'));
  expect(screen.getByLabelText('对话温度')).toHaveValue(0.3);
  expect(screen.getByLabelText('系统提示词')).toHaveValue('');
  expect(screen.getByLabelText('检索相似度阈值')).toHaveValue(0.25);
  expect(screen.getByLabelText('对话历史轮数')).toHaveValue(20);
  expect(screen.getByLabelText('拒答文案')).toHaveValue('资料中未提及该问题的确切依据。');
});
