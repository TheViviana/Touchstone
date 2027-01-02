import { createMemoryUpdater } from '@adapters';
import { createUpdaterService } from '@services';
import type { AppConfigValues, DiagnosticsService, SettingsService } from '@services';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { openSettingsDetail } from '../../test/settings-ui';
import { createTestServices } from '../../test/services';
import { DiagnosticsPanel } from './DiagnosticsPanel';

const services = createTestServices();
const render = (ui: ReactElement) => renderWithServices(ui, services);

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
    exportBundle: vi.fn(async () => '/tmp/logs/diagnostics-demo.md'),
    checkIntegrity: vi.fn(async () => ({
      notesInDb: 1,
      filesOnDisk: 1,
      chunksInIndex: 1,
      missingFiles: [],
      unindexedFiles: [],
      staleChunks: [],
      truncated: false,
    })),
  };
  const updater = createUpdaterService({
    port: createMemoryUpdater({ currentVersion: '0.5.0' }),
    startupCheck: { get: () => false },
  });
  render(<DiagnosticsPanel diagnostics={diagnostics} updater={updater} />);

  expect(await screen.findByText('RAG2 桥：异常 · 索引漂移')).toBeInTheDocument();
  expect(await screen.findByTestId('update-panel')).toBeInTheDocument();
  expect(await screen.findByTestId('update-current-version')).toHaveTextContent('0.5.0');
  expect(screen.getByTestId('diagnostics-index')).toHaveTextContent('索引漂移：未知');
  expect(screen.getByTestId('diagnostics-index')).toHaveTextContent('桥不可达，漂移未知');
  expect(screen.getByTestId('module-list')).toHaveTextContent('内置 PDF（导入器）· 启用');
  expect(screen.getByTestId('module-list')).toHaveTextContent('清洗器（清洗器）· 禁用：未知原因');
  const checkedAt = screen.getByTestId('diagnostics-checked-at');
  expect(checkedAt).toHaveTextContent('检测时间：');
  expect(checkedAt).toHaveTextContent(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);
  expect(checkedAt).not.toHaveTextContent('2026-12-24T12:00:00+08:00');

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
    exportBundle: vi.fn(async () => '/tmp/logs/diagnostics-demo.md'),
    checkIntegrity: vi.fn(async () => ({
      notesInDb: 1,
      filesOnDisk: 1,
      chunksInIndex: 1,
      missingFiles: [],
      unindexedFiles: [],
      staleChunks: [],
      truncated: false,
    })),
  };
  render(<DiagnosticsPanel diagnostics={diagnostics} />);

  const diagnosticsAlert = await screen.findByTestId('diagnostics-error');
  expect(diagnosticsAlert).toHaveTextContent('STATE_INVALID');
  expect(diagnosticsAlert).toHaveTextContent('操作状态已变化，请刷新后重试');
  expect(diagnosticsAlert).toHaveTextContent('状态检测失败');
  expect(diagnosticsAlert).toHaveTextContent('桥未启动');
  await userEvent.click(screen.getByTestId('diagnostics-refresh'));
  await waitFor(() => expect(screen.queryByTestId('diagnostics-error')).not.toBeInTheDocument());
  expect(screen.queryByTestId('diagnostics-index')).not.toBeInTheDocument();
  expect(screen.getByTestId('health-item-index')).toHaveAttribute('data-status', 'ok');

  await userEvent.click(screen.getByTestId('rebuild-db'));
  const rebuildAlert = await screen.findByTestId('rebuild-error');
  expect(rebuildAlert).toHaveTextContent('重建失败');
  expect(rebuildAlert).toHaveTextContent('磁盘只读');
});

import { SettingsButton } from '../shell/SettingsButton';

const EXTRA_CONFIG: AppConfigValues = {
  workspace: '/tmp/ws',
  ragUrl: 'http://127.0.0.1:8010',
  llmUrl: 'http://127.0.0.1:8000',
  anythingllmUrl: 'http://127.0.0.1:3001',
  ragWorkspace: 'rag2',
  pdfEngine: 'builtin',
  imageEngine: 'builtin',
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
    imageKeyStatus: vi.fn(async () => 'missing' as const),
    saveImageKey: vi.fn(async () => undefined),
    clearImageKey: vi.fn(async () => undefined),
    ttsKeyStatus: vi.fn(async () => 'missing' as const),
    saveTtsKey: vi.fn(async () => undefined),
    clearTtsKey: vi.fn(async () => undefined),
    sttKeyStatus: vi.fn(async () => 'missing' as const),
    saveSttKey: vi.fn(async () => undefined),
    clearSttKey: vi.fn(async () => undefined),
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
  await openSettingsDetail('models');

  expect(await screen.findByLabelText('模型提供商')).toHaveValue('omlx');
  const modelSelect = screen.getByLabelText('模型');
  await userEvent.click(screen.getByTestId('omlx-fetch-models'));
  await waitFor(() =>
    expect(screen.getByTestId('model-options-status')).toHaveTextContent('已发现 2 个模型'),
  );
  expect(screen.queryByTestId('omlx-models-message')).not.toBeInTheDocument();
  await waitFor(() => expect(modelSelect).toHaveValue('中文主力MoE-日常对话/Agent'));
  await userEvent.selectOptions(modelSelect, 'embed-model');
  await userEvent.click(screen.getByTestId('settings-config-save'));
  await waitFor(() =>
    expect(settings.saveConfig).toHaveBeenCalledWith(
      expect.objectContaining({ llmModel: 'embed-model' }),
    ),
  );

  const failing = extraFakeSettings({ modelsError: 'oMLX 返回 404' });
  cleanup();
  render(<SettingsButton settings={failing} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('models');
  await userEvent.click(await screen.findByTestId('omlx-fetch-models'));
  const modelsError = await screen.findByTestId('omlx-models-message');
  expect(modelsError).toHaveTextContent('获取模型失败');
  expect(modelsError).toHaveTextContent('oMLX 返回 404');
});

test('模型设置只允许下拉选择，不再提供手工输入框', async () => {
  const settings = extraFakeSettings({ models: ['model-a', 'model-b'] });
  render(<SettingsButton settings={settings} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('models');

  expect(screen.queryByTestId('model-manual-input')).not.toBeInTheDocument();
  const select = await screen.findByLabelText('模型');
  await waitFor(() => expect(select).toHaveValue('model-a'));
  await userEvent.selectOptions(select, 'model-b');
  await userEvent.click(screen.getByTestId('settings-config-save'));
  await waitFor(() =>
    expect(settings.saveConfig).toHaveBeenCalledWith(
      expect.objectContaining({ llmModel: 'model-b' }),
    ),
  );
});

test('AnythingLLM 兼容索引参数：默认推荐值、恢复默认并保存', async () => {
  const settings = extraFakeSettings({
    config: { ragEmbedModel: 'custom-model', ragChunkMaxChars: 900 },
  });
  render(<SettingsButton settings={settings} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('rag');
  expect(await screen.findByTestId('settings-card-rag-params')).toBeVisible();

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
  await userEvent.click(screen.getByTestId('settings-config-save'));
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
  await openSettingsDetail('models');

  const provider = await screen.findByLabelText('模型提供商');
  await userEvent.selectOptions(provider, 'deepseek');
  expect(screen.getByLabelText('模型服务地址')).toHaveValue('https://api.deepseek.com');
  expect(screen.getByTestId('llm-key-status')).toHaveTextContent('DeepSeek API Key');

  await openSettingsDetail('chat');
  expect(await screen.findByTestId('settings-panel-chat')).toBeVisible();
  await userEvent.selectOptions(screen.getByLabelText('对话模式'), 'chat');
  const contextChars = screen.getByLabelText('资料上下文最大字符数');
  await userEvent.clear(contextChars);
  await userEvent.type(contextChars, '8000');
  const historyChars = screen.getByLabelText('历史消息字符上限');
  await userEvent.clear(historyChars);
  await userEvent.type(historyChars, '500');
  const temp = screen.getByLabelText('对话温度');
  await userEvent.clear(temp);
  await userEvent.type(temp, '0.8');
  const maxTokens = screen.getByLabelText('最大输出 tokens');
  await userEvent.clear(maxTokens);
  await userEvent.type(maxTokens, '2048');
  const topK = screen.getByLabelText('AI 回答召回条数（topK）');
  await userEvent.clear(topK);
  await userEvent.type(topK, '12');
  const threshold = screen.getByLabelText('AI 回答相似度阈值');
  await userEvent.clear(threshold);
  await userEvent.type(threshold, '0.4');
  const history = screen.getByLabelText('对话历史轮数');
  await userEvent.clear(history);
  await userEvent.type(history, '10');
  await userEvent.click(screen.getByTestId('settings-config-save'));
  expect(
    JSON.parse(window.localStorage.getItem('touchstone.chat.preferences') ?? '{}'),
  ).toMatchObject({
    chatMode: 'chat',
    maxContextChars: 8000,
    historyCharLimit: 500,
    temperature: 0.8,
    maxTokens: 2048,
    topK: 12,
    similarityThreshold: 0.4,
    historyTurns: 10,
  });

  await openSettingsDetail('tasks');
  await userEvent.click(screen.getByRole('radio', { name: /联网翻译/ }));
  await userEvent.selectOptions(screen.getByLabelText('目标语言'), '日文');
  expect(
    JSON.parse(window.localStorage.getItem('touchstone.translate.settings.v1') ?? '{}'),
  ).toMatchObject({ mode: 'online', targetLang: '日文' });

  await openSettingsDetail('prompts');
  await userEvent.click(screen.getByTestId('prompts-tab-system'));
  await userEvent.type(screen.getByLabelText('Query 模式提示词'), '只依据资料');
  await userEvent.type(screen.getByLabelText('系统提示词'), '先给结论');
  const refusal = screen.getByLabelText('拒答文案');
  await userEvent.clear(refusal);
  await userEvent.type(refusal, '资料不足');
  await userEvent.click(screen.getByTestId('prompt-system-save'));
  expect(
    JSON.parse(window.localStorage.getItem('touchstone.chat.preferences') ?? '{}'),
  ).toMatchObject({
    chatMode: 'chat',
    queryModePrompt: '只依据资料',
    systemPrompt: '先给结论',
    refusalResponse: '资料不足',
  });

  await openSettingsDetail('chat');
  await userEvent.click(screen.getByTestId('chat-prefs-reset'));
  expect(screen.getByLabelText('对话温度')).toHaveValue(0.3);
  expect(screen.getByLabelText('AI 回答相似度阈值')).toHaveValue(0.25);
  expect(screen.getByLabelText('对话历史轮数')).toHaveValue(20);
  expect(screen.getByLabelText('对话模式')).toHaveValue('query');
  expect(screen.getByLabelText('资料上下文最大字符数')).toHaveValue(6000);
  expect(screen.getByLabelText('历史消息字符上限')).toHaveValue(300);
  await userEvent.click(screen.getByTestId('settings-config-save'));
  await openSettingsDetail('prompts');
  await userEvent.click(screen.getByTestId('prompts-tab-system'));
  expect(screen.getByLabelText('系统提示词')).toHaveValue('先给结论');
  expect(screen.getByLabelText('Query 模式提示词')).toHaveValue('只依据资料');
  expect(screen.getByLabelText('拒答文案')).toHaveValue('资料不足');
});

test('模型列表为空或未提供发现接口时给出明确空态与重试提示', async () => {
  const empty = extraFakeSettings({ models: [] });
  render(<SettingsButton settings={empty} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('models');
  const select = await screen.findByLabelText('模型');
  await waitFor(() =>
    expect(screen.getByTestId('omlx-models-message')).toHaveTextContent(
      '当前服务未返回模型列表，请检查服务地址或改用「自动选择」',
    ),
  );
  expect(select).toHaveValue('');
  expect(select).toHaveTextContent('暂无可用模型');
  cleanup();

  const withoutDiscovery = { ...empty };
  delete withoutDiscovery.listLlmModels;
  render(<SettingsButton settings={withoutDiscovery} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('models');
  expect(await screen.findByTestId('model-options-status')).toHaveTextContent(
    '当前环境未提供模型发现接口，请检查应用装配',
  );
  expect(screen.queryByTestId('omlx-fetch-models')).not.toBeInTheDocument();
});

test('诊断面板展示本地隐私网关本次会话遮蔽计数', async () => {
  const diagnostics: DiagnosticsService = {
    snapshot: vi.fn(async () => ({
      services: [],
      index: { chunks: 1, drift: false, detail: '索引一致（1 块）' },
      workspacePath: '/tmp/ws',
      logsPath: '/tmp/ws/.touchstone/jobs',
      modules: [],
      checkedAt: '2026-12-26T12:00:00+08:00',
      privacy: {
        counts: { email: 1, phone: 2, ipv4: 3, secret: 4 },
        total: 10,
      },
    })),
    rebuildDatabase: vi.fn(async () => ({ notes: 0, versions: 0, skipped: [] })),
    exportBundle: vi.fn(async () => '/tmp/logs/diagnostics-demo.md'),
    checkIntegrity: vi.fn(async () => ({
      notesInDb: 1,
      filesOnDisk: 1,
      chunksInIndex: 1,
      missingFiles: [],
      unindexedFiles: [],
      staleChunks: [],
      truncated: false,
    })),
  };
  render(<DiagnosticsPanel diagnostics={diagnostics} />);
  const line = await screen.findByTestId('privacy-stats');
  expect(line).toHaveTextContent(
    '本地隐私网关：本次会话已遮蔽 10 处（邮箱 1 · 手机号 2 · IPv4 3 · 密钥 4）',
  );
});

test('点击导出诊断包调用服务并展示返回路径', async () => {
  const exportBundle = vi.fn(
    async () => '/Users/demo/Library/Logs/com.touchstone.app/diagnostics-demo.md',
  );
  const diagnostics: DiagnosticsService = {
    snapshot: vi.fn(async () => ({
      services: [],
      index: { chunks: 0, drift: false, detail: '空索引' },
      workspacePath: '/tmp/ws',
      logsPath: '/tmp/ws/.touchstone/jobs',
      modules: [],
      checkedAt: '2026-12-26T12:00:00+08:00',
    })),
    rebuildDatabase: vi.fn(async () => ({ notes: 0, versions: 0, skipped: [] })),
    exportBundle,
    checkIntegrity: vi.fn(async () => ({
      notesInDb: 1,
      filesOnDisk: 1,
      chunksInIndex: 1,
      missingFiles: [],
      unindexedFiles: [],
      staleChunks: [],
      truncated: false,
    })),
  };
  render(<DiagnosticsPanel diagnostics={diagnostics} />);
  await userEvent.click(await screen.findByTestId('export-diagnostics'));
  expect(exportBundle).toHaveBeenCalledTimes(1);
  expect(await screen.findByTestId('export-path')).toHaveTextContent(
    '/Users/demo/Library/Logs/com.touchstone.app/diagnostics-demo.md',
  );
  expect(screen.queryByTestId('export-error')).not.toBeInTheDocument();
});

test('导出诊断包失败时展示错误信息', async () => {
  const diagnostics: DiagnosticsService = {
    snapshot: vi.fn(async () => ({
      services: [],
      index: { chunks: 0, drift: false, detail: '空索引' },
      workspacePath: '/tmp/ws',
      logsPath: '/tmp/ws/.touchstone/jobs',
      modules: [],
      checkedAt: '2026-12-26T12:00:00+08:00',
    })),
    rebuildDatabase: vi.fn(async () => ({ notes: 0, versions: 0, skipped: [] })),
    exportBundle: vi.fn(async () => {
      throw new Error('磁盘只读');
    }),
    checkIntegrity: vi.fn(async () => ({
      notesInDb: 1,
      filesOnDisk: 1,
      chunksInIndex: 1,
      missingFiles: [],
      unindexedFiles: [],
      staleChunks: [],
      truncated: false,
    })),
  };
  render(<DiagnosticsPanel diagnostics={diagnostics} />);
  await userEvent.click(await screen.findByTestId('export-diagnostics'));
  const exportAlert = await screen.findByTestId('export-error');
  expect(exportAlert).toHaveTextContent('导出失败');
  expect(exportAlert).toHaveTextContent('磁盘只读');
  expect(screen.queryByTestId('export-path')).not.toBeInTheDocument();
});
