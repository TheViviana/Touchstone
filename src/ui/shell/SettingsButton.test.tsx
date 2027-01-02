import type { DiagnosticsService, KnowledgeService, RagAdminService } from '@services';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { openSettingsDetail } from '../../test/settings-ui';
import { createTestServices } from '../../test/services';
import { loadTranslateSettings } from '../reading/translate-settings';
import { requestOpenSettings } from '../settings/settings-events';
import { SettingsButton } from './SettingsButton';
import {
  diagnosticSnapshot,
  fakeDiagnostics,
  fakeSettings,
} from '../../test/settings-button-helpers';

const services = createTestServices();
const render = (ui: ReactElement) => renderWithServices(ui, services);

async function ensureCard(id: string) {
  expect(await screen.findByTestId(`settings-card-${id}`)).toBeVisible();
}

beforeEach(() => {
  window.localStorage.clear();
});

test('设置入口打开居中模态窗口：直接显示当前页与记住上次页面，Esc 与点外部关闭', async () => {
  render(<SettingsButton />);

  const trigger = screen.getByRole('button', { name: '设置' });
  await userEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: '设置' });
  expect(dialog).toHaveTextContent('外观与配色');
  expect(screen.getByTestId('settings-overlay').parentElement).toBe(document.body);
  expect(screen.getByTestId('settings-panel-appearance')).toBeInTheDocument();
  expect(within(dialog).getByRole('radio', { name: '浅色' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  expect(screen.queryByTestId('settings-overview')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '进入详细设置' })).not.toBeInTheDocument();

  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument();

  await userEvent.click(trigger);
  expect(dialog).toHaveTextContent('外观与配色');
  requestOpenSettings('editor');
  expect(await screen.findByTestId('settings-panel-editor')).toBeInTheDocument();
  expect(screen.getByLabelText('编辑字号')).toHaveValue('14');
  expect(window.localStorage.getItem('touchstone.settings.page')).toBe('editor');

  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument();

  await userEvent.click(trigger);
  expect(dialog).toHaveTextContent('笔记与阅读');
  expect(screen.getByTestId('settings-tab-general')).toHaveAttribute('aria-current', 'page');
  await userEvent.click(document.body);
  expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument();

  // 不单独提供关闭按钮（Esc/点外部即可）；没有持久化偏好时回退到外观页。
  await userEvent.click(trigger);
  expect(screen.queryByRole('button', { name: '关闭设置' })).not.toBeInTheDocument();
  await userEvent.click(document.body);
  expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument();
  window.localStorage.setItem('touchstone.settings.page', 'invalid-page');
  await userEvent.click(trigger);
  expect(screen.getByRole('dialog', { name: '设置' })).toHaveTextContent('外观与配色');
});

test('设置已打开时收到深链会直达目标页设置面板', async () => {
  render(<SettingsButton />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  expect(screen.getByTestId('settings-panel-appearance')).toBeInTheDocument();

  requestOpenSettings('editor');
  expect(await screen.findByTestId('settings-panel-editor')).toBeInTheDocument();
  expect(
    screen
      .getByTestId('settings-section-editor')
      .querySelector('[data-testid="settings-page-effect"]'),
  ).toHaveTextContent('即时生效');
});

test('支持设置搜索过滤与空结果提示', async () => {
  render(<SettingsButton />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));

  const search = screen.getByLabelText('搜索设置');
  await userEvent.type(search, 'mineru');
  expect(screen.getByTestId('settings-search-popover')).toBeInTheDocument();
  expect(screen.getByTestId('settings-search-result-import-parsing')).toBeInTheDocument();

  await userEvent.clear(search);
  expect(screen.queryByTestId('settings-search-popover')).not.toBeInTheDocument();
  await userEvent.type(search, 'zzz-no-match');
  expect(screen.getByText('没有匹配的设置项')).toBeInTheDocument();
  expect(screen.getByTestId('settings-search-popover')).toBeInTheDocument();
});

test('工作台快捷入口通过事件直接打开指定设置页；RAG 页无服务时仍可改召回条数', async () => {
  render(<SettingsButton />);
  requestOpenSettings('rag');
  const dialog = await screen.findByRole('dialog', { name: '设置' });
  expect(dialog).toHaveTextContent('知识库与检索');
  expect(screen.getByText('当前环境未注入知识库服务。')).toBeInTheDocument();

  const topK = screen.getByLabelText('知识库页默认召回条数');
  expect(topK).toHaveValue(8);
  await userEvent.clear(topK);
  await userEvent.type(topK, '15');
  expect(window.localStorage.getItem('touchstone.rag.topn')).toBe('15');
  expect(topK).toHaveValue(15);
  await userEvent.tab();
  expect(topK).toHaveValue(15);

  // 非数字输入失焦后夹回默认值，避免坏值进存储。
  await userEvent.clear(topK);
  await userEvent.type(topK, 'abc');
  await userEvent.tab();
  expect(topK).toHaveValue(8);
});

test('翻译设置与目标语言在设置窗口内改动即保存；无桌面服务时不显示 Key 表单', async () => {
  render(<SettingsButton />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('tasks');

  expect(screen.getAllByText('当前环境不支持读写 config.toml').length).toBeGreaterThan(0);
  expect(screen.queryByTestId('llm-key-status')).not.toBeInTheDocument();
  expect(screen.getByRole('radio', { name: /AI 翻译/ })).toBeEnabled();

  await userEvent.click(screen.getByRole('radio', { name: /联网翻译/ }));
  expect(loadTranslateSettings().mode).toBe('online');
  await userEvent.selectOptions(screen.getByLabelText('目标语言'), '日文');
  expect(loadTranslateSettings().targetLang).toBe('日文');
});

test('未配置 oMLX Key 时禁用 AI 翻译并提示；保存后启用、清除后禁用；配置可保存', async () => {
  const settings = fakeSettings({ llm: 'missing' });
  const diagnostics = fakeDiagnostics();
  render(<SettingsButton settings={settings} diagnostics={diagnostics} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('models');
  await ensureCard('models-key');

  expect(await screen.findByTestId('llm-key-status')).toHaveTextContent('oMLX API Key：未配置');
  expect(screen.getByRole('button', { name: '保存 Key' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '清除 Key' })).toBeDisabled();

  await openSettingsDetail('tasks');
  const ai = screen.getByRole('radio', { name: /AI 翻译/ });
  expect(ai).toBeDisabled();
  expect(screen.getByText('需先保存 oMLX API Key 才能启用 AI 翻译')).toBeInTheDocument();

  // 回到模型页修改配置并保存。
  await openSettingsDetail('models');
  await ensureCard('models-key');
  const url = await screen.findByLabelText('oMLX 服务地址');
  await userEvent.clear(url);
  await userEvent.type(url, 'http://127.0.0.1:9000');
  await userEvent.click(screen.getByTestId('settings-config-save'));
  expect(await screen.findByText(/配置已保存到 config\.toml/)).toBeInTheDocument();
  expect(settings.saveConfig).toHaveBeenCalledWith(
    expect.objectContaining({ llmUrl: 'http://127.0.0.1:9000' }),
  );

  // 检测 oMLX 连接。
  await userEvent.click(screen.getByRole('button', { name: '检测模型连接' }));
  expect(await screen.findByText('oMLX：可用 · 可用')).toBeInTheDocument();
  expect(diagnostics.snapshot).toHaveBeenCalledTimes(1);

  await userEvent.type(screen.getByLabelText('模型 API Key'), 'sk-test-key');
  await userEvent.click(screen.getByRole('button', { name: '保存 Key' }));
  await waitFor(() => expect(screen.getByTestId('llm-key-status')).toHaveTextContent('已配置'));
  expect(settings.saveLlmKey).toHaveBeenCalledWith('sk-test-key');
  expect(screen.getByLabelText('模型 API Key')).toHaveValue('');
  expect(screen.getByText('API Key 已保存到本地凭据文件')).toBeInTheDocument();

  await openSettingsDetail('tasks');
  expect(screen.getByRole('radio', { name: /AI 翻译/ })).toBeEnabled();

  await openSettingsDetail('models');
  await ensureCard('models-key');
  await userEvent.click(screen.getByRole('button', { name: '清除 Key' }));
  await waitFor(() => expect(screen.getByTestId('llm-key-status')).toHaveTextContent('未配置'));
  expect(settings.clearLlmKey).toHaveBeenCalledTimes(1);
  expect(screen.getByText('已清除本地保存的 API Key')).toBeInTheDocument();

  await openSettingsDetail('tasks');
  expect(screen.getByRole('radio', { name: /AI 翻译/ })).toBeDisabled();
});

test('读取或保存 Key 失败时禁用 AI 翻译并在面板内提示原因；配置读取失败也提示', async () => {
  const settings = fakeSettings({
    llm: 'error',
    loadError: '配置文件损坏',
    saveKeyError: '无法访问本地 API Key 存储（写入）：denied',
  });
  render(<SettingsButton settings={settings} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('models');
  await ensureCard('models-key');

  expect(await screen.findByTestId('llm-key-status')).toHaveTextContent('读取失败');
  expect(screen.getByText('配置文件损坏')).toBeInTheDocument();

  await userEvent.type(screen.getByLabelText('oMLX API Key'), 'sk-test');
  await userEvent.click(screen.getByRole('button', { name: '保存 Key' }));
  expect(await screen.findByText('无法访问本地 API Key 存储（写入）：denied')).toBeInTheDocument();

  await openSettingsDetail('tasks');
  expect(screen.getByRole('radio', { name: /AI 翻译/ })).toBeDisabled();
  expect(screen.getByText('无法读取本地 API Key 存储，请重新保存')).toBeInTheDocument();
});

test('诊断分区展示系统状态、工作区路径与数据库重建', async () => {
  const diagnostics = fakeDiagnostics();
  render(<SettingsButton diagnostics={diagnostics} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('diagnostics');

  expect(await screen.findByTestId('health-item-services')).toHaveAttribute('data-status', 'ok');
  expect(screen.getByTestId('workspace-path')).toHaveTextContent('/tmp/ws');
  expect(screen.getByTestId('rebuild-db')).toBeInTheDocument();
});

test('未注入诊断服务时诊断页给出说明', async () => {
  render(<SettingsButton />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('diagnostics');
  expect(
    screen.getByText('当前环境未注入诊断服务。', { selector: '.settings-hint' }),
  ).toBeInTheDocument();
});

test('RAG 设置：连接检测展示索引状态，可重载/重建索引并保存 RAG 配置', async () => {
  const knowledge: KnowledgeService = {
    status: vi.fn(async () => ({
      chunks: 12,
      drift: false,
      strategy: 'hybrid',
      chunksFingerprint: 'fp-disk',
      loadedFingerprint: 'fp-loaded',
    })),
    search: vi.fn(async () => []),
    verify: vi.fn(async () => {
      throw new Error('测试未触发引用校验');
    }),
    documents: vi.fn(async () => []),
  };
  const ragAdmin: RagAdminService = {
    health: vi.fn(async () => ({
      chunks: 12,
      drift: false,
      chunksFileFp: 'fp-disk',
      loadedFp: 'fp-loaded',
    })),
    reload: vi.fn(async () => ({ loadedFp: 'fp-loaded' })),
    rebuild: vi.fn(async () => ({ exitCode: 0 })),
  };
  const settings = fakeSettings();
  render(<SettingsButton settings={settings} knowledge={knowledge} ragAdmin={ragAdmin} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('rag');

  await userEvent.click(screen.getByTestId('rag-test-connection'));
  const status = await screen.findByTestId('rag-status');
  expect(status).toHaveTextContent('12');
  expect(status).toHaveTextContent('hybrid');
  expect(status).toHaveTextContent('fp-disk');
  expect(status).toHaveTextContent('无漂移');

  await userEvent.click(screen.getByTestId('rag-reload'));
  expect(await screen.findByText(/索引已重载（指纹 fp-loaded）/)).toBeInTheDocument();
  await userEvent.click(screen.getByTestId('rag-rebuild'));
  expect(await screen.findByText('索引重建完成')).toBeInTheDocument();
  expect(ragAdmin.reload).toHaveBeenCalledTimes(1);
  expect(ragAdmin.rebuild).toHaveBeenCalledTimes(1);

  expect(screen.queryByLabelText('RAG2 桥地址')).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('检索引擎'), 'external');
  const ragUrl = await screen.findByLabelText('RAG2 桥地址');
  await userEvent.clear(ragUrl);
  await userEvent.type(ragUrl, 'http://127.0.0.1:9010');
  await userEvent.type(screen.getByLabelText('索引重建脚本目录'), '/tools');
  await userEvent.clear(screen.getByLabelText('Python 解释器'));
  await userEvent.type(screen.getByLabelText('Python 解释器'), 'python3.12');
  await userEvent.click(screen.getByTestId('settings-config-save'));
  expect(await screen.findByText(/配置已保存到 config\.toml/)).toBeInTheDocument();
  expect(settings.saveConfig).toHaveBeenCalledWith(
    expect.objectContaining({
      ragUrl: 'http://127.0.0.1:9010',
      ragToolsDir: '/tools',
      ragPython: 'python3.12',
    }),
  );
});

test('RAG 连接/重载/重建失败与异常状态都给出明确提示', async () => {
  const knowledge: KnowledgeService = {
    status: vi
      .fn<KnowledgeService['status']>()
      .mockRejectedValueOnce(new Error('端口未启动'))
      .mockResolvedValue({
        chunks: 3,
        drift: true,
        strategy: '',
        chunksFingerprint: '',
        loadedFingerprint: '',
      }),
    search: vi.fn(async () => []),
    verify: vi.fn(async () => {
      throw new Error('测试未触发引用校验');
    }),
    documents: vi.fn(async () => []),
  };
  const ragAdmin: RagAdminService = {
    health: vi.fn(),
    reload: vi.fn(async () => {
      throw new Error('桥拒绝重载');
    }),
    rebuild: vi.fn(async () => {
      throw '字符串错误';
    }),
  };
  render(<SettingsButton knowledge={knowledge} ragAdmin={ragAdmin} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('rag');

  await userEvent.click(screen.getByTestId('rag-test-connection'));
  expect(await screen.findByText('连接失败')).toBeInTheDocument();
  expect(screen.getByTestId('error-detail')).toHaveTextContent('端口未启动');

  await userEvent.click(screen.getByTestId('rag-test-connection'));
  expect(await screen.findByText('连接成功')).toBeInTheDocument();
  expect(screen.getByTestId('rag-status')).toHaveTextContent('有漂移');
  expect(screen.getByTestId('rag-status')).toHaveTextContent('—');

  await userEvent.click(screen.getByTestId('rag-reload'));
  expect(await screen.findByText('重载失败')).toBeInTheDocument();
  expect(screen.getByTestId('error-detail')).toHaveTextContent('桥拒绝重载');
  await userEvent.click(screen.getByTestId('rag-rebuild'));
  expect(await screen.findByText('重建失败')).toBeInTheDocument();
  expect(screen.getByTestId('error-detail')).toHaveTextContent('字符串错误');
});

test('导入与解析设置：切换引擎/OCR/档位、官方 API 授权、保存配置与 MinerU Key 管理', async () => {
  const settings = fakeSettings({ mineru: 'missing' });
  const diagnostics = fakeDiagnostics();
  render(<SettingsButton settings={settings} diagnostics={diagnostics} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('import');

  const engine = await screen.findByLabelText('默认 PDF 引擎');
  await userEvent.selectOptions(engine, 'mineru');
  await userEvent.type(screen.getByLabelText('MinerU 路径'), '/opt/bin/mineru-kit');
  await userEvent.selectOptions(screen.getByLabelText('MinerU 档位'), 'advanced');
  await userEvent.selectOptions(screen.getByLabelText('MinerU OCR 模式'), 'auto');

  // 官方模式默认不放行上传，需显式勾选授权。
  expect(screen.queryByLabelText('允许上传文档到 mineru.net')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('radio', { name: '官方 API' }));
  const consent = screen.getByLabelText('允许上传文档到 mineru.net');
  expect(consent).not.toBeChecked();
  await userEvent.click(consent);
  expect(consent).toBeChecked();

  await userEvent.click(screen.getByTestId('settings-config-save'));
  expect(await screen.findByText(/配置已保存到 config\.toml/)).toBeInTheDocument();
  expect(settings.saveConfig).toHaveBeenCalledWith(
    expect.objectContaining({
      pdfEngine: 'mineru',
      imageEngine: 'builtin',
      mineruBin: '/opt/bin/mineru-kit',
      mineruTier: 'advanced',
      mineruOcrMode: 'auto',
      mineruMode: 'official',
      mineruUploadConsent: true,
    }),
  );

  // 检测 MinerU。
  await userEvent.click(screen.getByRole('button', { name: '检测 MinerU' }));
  expect(await screen.findByText('MinerU：未启用 · 未启用（使用内置解析器）')).toBeInTheDocument();

  expect(await screen.findByTestId('mineru-key-status')).toHaveTextContent(
    'MinerU API Key：未配置',
  );
  expect(screen.getByRole('button', { name: '保存 Key' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '清除 Key' })).toBeDisabled();

  await userEvent.type(screen.getByLabelText('MinerU API Key'), 'mu-token-0000');
  await userEvent.click(screen.getByRole('button', { name: '保存 Key' }));
  await waitFor(() => expect(screen.getByTestId('mineru-key-status')).toHaveTextContent('已配置'));
  expect(settings.saveMineruKey).toHaveBeenCalledWith('mu-token-0000');
  expect(screen.getByText('API Key 已保存到本地凭据文件')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: '清除 Key' }));
  await waitFor(() => expect(screen.getByTestId('mineru-key-status')).toHaveTextContent('未配置'));
  expect(settings.clearMineruKey).toHaveBeenCalledTimes(1);
  expect(screen.getByText('已清除本地保存的 API Key')).toBeInTheDocument();
});

test('导入设置：配置与原子上报失败显示原因；无配置服务时给出说明', async () => {
  const settings = fakeSettings({
    saveError: '官方 MinerU API 需要显式确认将文档上传到 mineru.net',
  });
  render(<SettingsButton settings={settings} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('import');

  await screen.findByLabelText('默认 PDF 引擎');
  await userEvent.click(screen.getByRole('radio', { name: '官方 API' }));
  await userEvent.click(screen.getByTestId('settings-config-save'));
  expect(
    await screen.findByText('官方 MinerU API 需要显式确认将文档上传到 mineru.net'),
  ).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '检测 MinerU' })).not.toBeInTheDocument();

  // 保存失败时草稿仍未保存：关闭前确认放弃。
  await userEvent.keyboard('{Escape}');
  expect(screen.getByTestId('settings-leave-confirm')).toBeInTheDocument();
  await userEvent.click(screen.getByTestId('settings-confirm-discard'));
  expect(screen.queryByRole('dialog', { name: '设置' })).not.toBeInTheDocument();
  render(<SettingsButton key="bare" />);
  const triggers = screen.getAllByRole('button', { name: '设置' });
  await userEvent.click(triggers[1]!);
  await openSettingsDetail('import');
  expect(screen.getAllByText('当前环境不支持读取 config.toml').length).toBeGreaterThan(0);
});

test('模型与导入：服务检测失败、清除 Key 失败与切换本地模式都有明确反馈', async () => {
  const settings = fakeSettings({
    llm: 'missing',
    mineru: 'missing',
    clearKeyError: '清除失败原因',
  });
  const diagnostics: DiagnosticsService = {
    snapshot: vi.fn(async () => {
      throw new Error('服务探测失败');
    }),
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
  render(<SettingsButton settings={settings} diagnostics={diagnostics} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));

  // 模型页：检测异常、保存后启用 AI 单选、清除失败。
  await openSettingsDetail('models');
  await ensureCard('models-key');
  await screen.findByTestId('llm-key-status');
  await userEvent.click(screen.getByRole('button', { name: '检测 oMLX 连接' }));
  expect(await screen.findByText('服务探测失败')).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('oMLX API Key'), 'sk-test');
  await userEvent.click(screen.getByRole('button', { name: '保存 Key' }));
  await openSettingsDetail('tasks');
  const ai = screen.getByRole('radio', { name: /AI 翻译/ });
  await waitFor(() => expect(ai).toBeEnabled());
  await userEvent.click(ai);
  expect(loadTranslateSettings().mode).toBe('ai');
  await openSettingsDetail('models');
  await ensureCard('models-key');
  await userEvent.click(screen.getByRole('button', { name: '清除 Key' }));
  expect(await screen.findByText('清除失败原因')).toBeInTheDocument();

  // 导入页：检测异常与切换回本地模式。
  await openSettingsDetail('import');
  await screen.findByLabelText('默认 PDF 引擎');
  await userEvent.click(screen.getByRole('button', { name: '检测 MinerU' }));
  expect(await screen.findByText('服务探测失败')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('radio', { name: '官方 API' }));
  await userEvent.click(screen.getByRole('radio', { name: '本地解析' }));
  expect(screen.getByRole('radio', { name: '本地解析' })).toHaveAttribute('aria-checked', 'true');
});

test('RAG 维护无知识服务时仍可重载与重建；MinerU 状态异常分支有对应文案', async () => {
  const ragAdmin: RagAdminService = {
    health: vi.fn(),
    reload: vi.fn(async () => ({ loadedFp: '' })),
    rebuild: vi.fn(async () => ({ exitCode: 0 })),
  };
  const settings = fakeSettings({ mineru: 'missing' });
  const diagnostics: DiagnosticsService = {
    snapshot: vi.fn(async () => ({
      ...diagnosticSnapshot(),
      services: [
        { id: 'mineru' as const, name: 'MinerU', status: 'warn' as const, detail: '版本不兼容' },
      ],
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
  render(<SettingsButton settings={settings} diagnostics={diagnostics} ragAdmin={ragAdmin} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));

  await openSettingsDetail('rag');
  expect(screen.queryByTestId('rag-test-connection')).toBeDisabled();
  await userEvent.click(screen.getByTestId('rag-reload'));
  expect(await screen.findByText('索引已重载')).toBeInTheDocument();
  await userEvent.click(screen.getByTestId('rag-rebuild'));
  expect(await screen.findByText('索引重建完成')).toBeInTheDocument();

  await openSettingsDetail('import');
  await screen.findByLabelText('默认 PDF 引擎');
  await userEvent.click(screen.getByRole('button', { name: '检测 MinerU' }));
  expect(await screen.findByText('MinerU：异常 · 版本不兼容')).toBeInTheDocument();

  // 第二次检测返回不到 MinerU 状态时给出缺省提示。
  vi.mocked(diagnostics.snapshot).mockResolvedValueOnce({
    ...diagnosticSnapshot(),
    services: [],
  });
  await userEvent.click(screen.getByRole('button', { name: '检测 MinerU' }));
  expect(await screen.findByText('未找到 MinerU 状态')).toBeInTheDocument();
});

test('设置面板对非 Error 异常与缺失服务状态给出兜底文案', async () => {
  const settings = fakeSettings({ llm: 'configured' });
  vi.mocked(settings.loadConfig).mockRejectedValueOnce('坏配置');
  vi.mocked(settings.saveLlmKey).mockRejectedValueOnce('保存被拒');
  vi.mocked(settings.clearLlmKey).mockRejectedValueOnce('清除被拒');
  const diagnostics: DiagnosticsService = {
    snapshot: vi
      .fn()
      .mockResolvedValueOnce({ ...diagnosticSnapshot(), services: [] })
      .mockRejectedValueOnce('探测字符串错误'),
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
  render(<SettingsButton settings={settings} diagnostics={diagnostics} />);
  await userEvent.click(screen.getByRole('button', { name: '设置' }));
  await openSettingsDetail('models');
  await ensureCard('models-key');

  expect(await screen.findByText('读取配置失败')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '检测 oMLX 连接' }));
  expect(await screen.findByText('未找到模型状态')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '检测 oMLX 连接' }));
  expect(await screen.findByText('检测失败')).toBeInTheDocument();

  await userEvent.type(screen.getByLabelText('oMLX API Key'), 'sk-test');
  await userEvent.click(screen.getByRole('button', { name: '保存 Key' }));
  expect(await screen.findByText('保存 oMLX API Key 失败')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '清除 Key' }));
  expect(await screen.findByText('清除 oMLX API Key 失败')).toBeInTheDocument();
});
