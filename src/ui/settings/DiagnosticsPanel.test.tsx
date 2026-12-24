import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import type { DiagnosticsService, DiagnosticsSnapshot } from '@services';
import { DiagnosticsPanel } from './DiagnosticsPanel';

const SNAPSHOT: DiagnosticsSnapshot = {
  services: [
    { id: 'rag', name: 'RAG2 桥', status: 'ok', detail: '已连接，索引一致（128 块）' },
    { id: 'llm', name: 'oMLX', status: 'warn', detail: '不可用：未配置 oMLX API Key' },
    { id: 'mineru', name: 'MinerU', status: 'off', detail: '未启用（使用内置解析器）' },
  ],
  index: { chunks: 128, drift: false, detail: '索引一致（128 块）' },
  workspacePath: '/tmp/workspace',
  logsPath: '/tmp/workspace/.touchstone/jobs',
  modules: [
    {
      id: 'importer-markdown',
      kind: 'importer',
      name: 'Markdown 导入器',
      entry: 'importer.markdown',
      enabled: true,
    },
    {
      id: 'broken-module',
      kind: 'translator',
      name: '坏模块',
      entry: 'translator.broken',
      enabled: false,
      reason: '入口不存在：translator.broken',
    },
  ],
  checkedAt: '2026-12-24T12:00:00+08:00',
};

function service(overrides: Partial<DiagnosticsService> = {}): DiagnosticsService {
  return {
    snapshot: vi.fn(async () => SNAPSHOT),
    rebuildDatabase: vi.fn(async () => ({ notes: 3, versions: 3, skipped: [] })),
    ...overrides,
  };
}

test('展示三个服务健康、索引漂移、工作区路径、日志位置与模块清单', async () => {
  render(<DiagnosticsPanel diagnostics={service()} />);
  await waitFor(() => {
    expect(screen.getByTestId('service-health-rag')).toHaveTextContent('RAG2 桥：正常');
  });
  expect(screen.getByTestId('service-health-llm')).toHaveTextContent(
    'oMLX：异常 · 不可用：未配置 oMLX API Key',
  );
  expect(screen.getByTestId('service-health-mineru')).toHaveTextContent(
    'MinerU：未启用 · 未启用（使用内置解析器）',
  );
  expect(screen.getByTestId('diagnostics-index')).toHaveTextContent('索引漂移：无漂移');
  expect(screen.getByTestId('diagnostics-index')).toHaveTextContent('索引一致（128 块）');
  expect(screen.getByTestId('workspace-path')).toHaveTextContent('/tmp/workspace');
  expect(screen.getByTestId('logs-path')).toHaveTextContent('/tmp/workspace/.touchstone/jobs');
  expect(screen.getByTestId('diagnostics-checked-at')).toHaveTextContent(
    '2026-12-24T12:00:00+08:00',
  );
  const modules = screen.getAllByTestId('module-item').map((node) => node.textContent);
  expect(modules).toEqual([
    'Markdown 导入器（导入器）· 启用',
    '坏模块（翻译器）· 禁用：入口不存在：translator.broken',
  ]);
});

test('点击刷新重新拉取快照；加载失败给出错误提示', async () => {
  const user = userEvent.setup();
  const snapshot = vi
    .fn(async () => SNAPSHOT)
    .mockRejectedValueOnce(new Error('探针不可用'))
    .mockResolvedValue(SNAPSHOT);
  const diagnostics = service({ snapshot });
  render(<DiagnosticsPanel diagnostics={diagnostics} />);
  await waitFor(() => {
    expect(screen.getByTestId('diagnostics-error')).toHaveTextContent('状态检测失败：探针不可用');
  });
  await user.click(screen.getByTestId('diagnostics-refresh'));
  await waitFor(() => {
    expect(screen.getByTestId('service-health-rag')).toBeInTheDocument();
  });
  expect(screen.queryByTestId('diagnostics-error')).not.toBeInTheDocument();
  expect(snapshot).toHaveBeenCalledTimes(2);
});

test('诊断按钮触发重建并展示计数与跳过原因；失败展示错误', async () => {
  const user = userEvent.setup();
  const rebuild = vi
    .fn(async () => ({
      notes: 3,
      versions: 3,
      skipped: [{ path: 'library/bad.md', reason: '笔记缺少 frontmatter' }],
    }))
    .mockRejectedValueOnce(new Error('磁盘只读'));
  render(<DiagnosticsPanel diagnostics={service({ rebuildDatabase: rebuild })} />);
  await waitFor(() => {
    expect(screen.getByTestId('rebuild-db')).toBeEnabled();
  });

  await user.click(screen.getByTestId('rebuild-db'));
  await waitFor(() => {
    expect(screen.getByTestId('rebuild-error')).toHaveTextContent('重建失败：磁盘只读');
  });

  await user.click(screen.getByTestId('rebuild-db'));
  await waitFor(() => {
    expect(screen.getByTestId('rebuild-result')).toHaveTextContent(
      '已重建 3 篇笔记、3 条版本，跳过 1 个文件。',
    );
  });
  expect(screen.getByTestId('rebuild-skipped')).toHaveTextContent(
    'library/bad.md：笔记缺少 frontmatter',
  );
  expect(rebuild).toHaveBeenCalledTimes(2);
});
