import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { IntegrityBanner } from './IntegrityBanner';

const base = {
  notesInDb: 1,
  filesOnDisk: 2,
  chunksInIndex: 1,
  missingFiles: [],
  unindexedFiles: [],
  staleChunks: [],
  truncated: false,
};

test('缺少动作回调与忙碌时只读展示且按钮禁用', async () => {
  const onRebuildDatabase = vi.fn();
  const { rerender } = render(
    <IntegrityBanner
      report={{ ...base, unindexedFiles: ['library/a.md'] }}
      onRebuildDatabase={onRebuildDatabase}
      busy
    />,
  );
  const button = screen.getByTestId('integrity-rebuild-db');
  expect(button).toBeDisabled();
  await userEvent.click(button);
  expect(onRebuildDatabase).not.toHaveBeenCalled();
  rerender(<IntegrityBanner report={{ ...base, missingFiles: ['library/missing.md'] }} />);
  expect(screen.getByTestId('integrity-missing-hint')).toBeInTheDocument();
  expect(screen.queryByTestId('integrity-open-maintenance')).not.toBeInTheDocument();
  expect(screen.queryByTestId('integrity-rebuild-db')).not.toBeInTheDocument();
});

test('点击缺失文件提示的打开诊断与维护按钮触发回调', async () => {
  const onOpenMaintenance = vi.fn();
  render(
    <IntegrityBanner
      report={{ ...base, missingFiles: ['library/missing.md'] }}
      onOpenMaintenance={onOpenMaintenance}
    />,
  );
  await userEvent.click(screen.getByTestId('integrity-open-maintenance'));
  expect(onOpenMaintenance).toHaveBeenCalledTimes(1);
});

test('缺失文件提示提供导出诊断包按钮，忙碌时禁用', async () => {
  const onExportDiagnostics = vi.fn();
  const { rerender } = render(
    <IntegrityBanner
      report={{ ...base, missingFiles: ['library/missing.md'] }}
      onExportDiagnostics={onExportDiagnostics}
    />,
  );
  await userEvent.click(screen.getByTestId('integrity-export-diagnostics'));
  expect(onExportDiagnostics).toHaveBeenCalledTimes(1);
  rerender(
    <IntegrityBanner
      report={{ ...base, missingFiles: ['library/missing.md'] }}
      onExportDiagnostics={onExportDiagnostics}
      busy
    />,
  );
  expect(screen.getByTestId('integrity-export-diagnostics')).toBeDisabled();
  rerender(<IntegrityBanner report={{ ...base, missingFiles: ['library/missing.md'] }} />);
  expect(screen.queryByTestId('integrity-export-diagnostics')).not.toBeInTheDocument();
});

test('bannerError 以统一错误横幅展示错误码、人话与重试动作', async () => {
  const onRetry = vi.fn();
  const { rerender } = render(
    <IntegrityBanner
      report={{ ...base, unindexedFiles: ['library/a.md'] }}
      onRebuildDatabase={vi.fn()}
      bannerError={{ code: 'FILE_READ_ONLY', message: '磁盘只读', onRetry }}
    />,
  );
  const alert = screen.getByTestId('integrity-error');
  expect(alert).toHaveTextContent('FILE_READ_ONLY');
  expect(alert).toHaveTextContent('文件或目录只读');
  expect(alert).toHaveTextContent('磁盘只读');
  await userEvent.click(screen.getByTestId('error-retry'));
  expect(onRetry).toHaveBeenCalledTimes(1);
  rerender(
    <IntegrityBanner
      report={{ ...base, unindexedFiles: ['library/a.md'] }}
      bannerError={{ code: 'STATE_INVALID', message: '网络错误' }}
    />,
  );
  expect(screen.getByTestId('integrity-error')).toHaveTextContent('STATE_INVALID');
  expect(screen.queryByTestId('error-retry')).not.toBeInTheDocument();
});

test('错误横幅查看帮助打开错误码对应排障锚点，未注入外链打开器时不渲染', async () => {
  const onOpenExternal = vi.fn();
  const { rerender } = render(
    <IntegrityBanner
      report={{ ...base, unindexedFiles: ['library/a.md'] }}
      bannerError={{ code: 'FILE_READ_ONLY', message: '重建数据库失败', detail: '磁盘只读' }}
      onOpenExternal={onOpenExternal}
    />,
  );
  const alert = screen.getByTestId('integrity-error');
  expect(alert).toHaveTextContent('FILE_READ_ONLY');
  expect(alert).toHaveTextContent('文件或目录只读');
  expect(alert).toHaveTextContent('重建数据库失败');
  await userEvent.click(screen.getByTestId('error-help'));
  expect(onOpenExternal).toHaveBeenCalledWith(
    'https://github.com/TheViviana/Touchstone/blob/main/docs/10-TROUBLESHOOTING.md#文件与工作区',
  );
  rerender(
    <IntegrityBanner
      report={{ ...base, unindexedFiles: ['library/a.md'] }}
      bannerError={{ code: 'FILE_READ_ONLY', message: '重建数据库失败' }}
    />,
  );
  expect(screen.queryByTestId('error-help')).not.toBeInTheDocument();
});
