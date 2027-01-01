import type { DiagnosticsService } from '@services';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { DiagnosticsBackups } from './DiagnosticsBackups';

const services = createTestServices();
const render = (ui: ReactElement) => renderWithServices(ui, services);

function diagnosticsWith(overrides: Partial<DiagnosticsService> = {}): DiagnosticsService {
  return {
    snapshot: vi.fn(),
    rebuildDatabase: vi.fn(),
    exportBundle: vi.fn(),
    checkIntegrity: vi.fn(),
    ...overrides,
  } as unknown as DiagnosticsService;
}

const stateEntry = {
  name: 'state-20261227-100000.db',
  kind: 'state',
  size: 4096,
  modifiedAt: '2026-12-27 10:00:00',
};
const corruptEntry = {
  name: 'corrupt-20261227T090000000Z.db',
  kind: 'corrupt',
  size: 12,
  modifiedAt: '2026-12-27 09:00:00',
};

test('列出 state 与 corrupt 备份，仅 state 可恢复，恢复成功后刷新并提示重启', async () => {
  const listDbBackups = vi
    .fn()
    .mockResolvedValueOnce([stateEntry, corruptEntry])
    .mockResolvedValueOnce([stateEntry, corruptEntry]);
  const restoreDbBackup = vi.fn(async (name: string) => ({
    restored: name,
    backupBefore: 'state-20261227-110000.db',
  }));
  render(<DiagnosticsBackups diagnostics={diagnosticsWith({ listDbBackups, restoreDbBackup })} />);
  const list = await screen.findByTestId('db-backup-list');
  expect(list).toHaveTextContent('state-20261227-100000.db');
  expect(list).toHaveTextContent('损坏隔离（仅保留供排查）');
  expect(list).toHaveTextContent('4096 字节');
  expect(screen.queryByTestId(`db-backup-restore-${corruptEntry.name}`)).not.toBeInTheDocument();
  await userEvent.click(screen.getByTestId(`db-backup-restore-${stateEntry.name}`));
  expect(screen.getByTestId(`db-backup-restore-${stateEntry.name}`)).toHaveTextContent(
    '确认恢复备份',
  );
  expect(restoreDbBackup).not.toHaveBeenCalled();
  await userEvent.click(screen.getByTestId(`db-backup-restore-cancel-${stateEntry.name}`));
  expect(screen.getByTestId(`db-backup-restore-${stateEntry.name}`)).toHaveTextContent('恢复');
  await userEvent.click(screen.getByTestId(`db-backup-restore-${stateEntry.name}`));
  await userEvent.click(screen.getByTestId(`db-backup-restore-${stateEntry.name}`));
  expect(await screen.findByTestId('db-backup-message')).toHaveTextContent(
    '已恢复备份 state-20261227-100000.db，请重启应用生效',
  );
  expect(restoreDbBackup).toHaveBeenCalledWith(stateEntry.name);
  expect(listDbBackups).toHaveBeenCalledTimes(2);
});

test('恢复失败展示 DB_RESTORE_FAILED 错误横幅并恢复按钮可用', async () => {
  const listDbBackups = vi.fn(async () => [stateEntry]);
  const restoreDbBackup = vi.fn(async () => {
    throw Object.assign(new Error('备份完整性校验失败'), { code: 'DB_RESTORE_FAILED' });
  });
  render(<DiagnosticsBackups diagnostics={diagnosticsWith({ listDbBackups, restoreDbBackup })} />);
  await userEvent.click(await screen.findByTestId(`db-backup-restore-${stateEntry.name}`));
  await userEvent.click(screen.getByTestId(`db-backup-restore-${stateEntry.name}`));
  const alert = await screen.findByTestId('db-backup-error');
  expect(alert).toHaveTextContent('DB_RESTORE_FAILED');
  expect(alert).toHaveTextContent('数据库备份恢复失败');
  expect(alert).toHaveTextContent('备份完整性校验失败');
  expect(screen.getByTestId(`db-backup-restore-${stateEntry.name}`)).toBeEnabled();
  expect(screen.queryByTestId('db-backup-message')).not.toBeInTheDocument();
  await userEvent.click(screen.getByTestId('db-backup-refresh'));
  await waitFor(() => expect(listDbBackups).toHaveBeenCalledTimes(2));
});

test('列表失败展示错误横幅；STATE_INVALID 视为当前环境不支持并显示空态', async () => {
  const listFails = vi.fn(async () => {
    throw Object.assign(new Error('读取失败'), { code: 'INTERNAL' });
  });
  const { unmount } = render(
    <DiagnosticsBackups diagnostics={diagnosticsWith({ listDbBackups: listFails })} />,
  );
  const alert = await screen.findByTestId('db-backup-error');
  expect(alert).toHaveTextContent('INTERNAL');
  expect(alert).toHaveTextContent('内部错误，请稍后重试');
  expect(alert).toHaveTextContent('读取失败');
  unmount();

  const listUnsupported = vi.fn(async () => {
    throw Object.assign(new Error('当前环境不支持'), { code: 'STATE_INVALID' });
  });
  const second = render(
    <DiagnosticsBackups diagnostics={diagnosticsWith({ listDbBackups: listUnsupported })} />,
  );
  expect(await screen.findByTestId('db-backup-empty')).toHaveTextContent('暂无数据库备份');
  expect(screen.queryByTestId('db-backup-error')).not.toBeInTheDocument();
  second.unmount();

  render(<DiagnosticsBackups diagnostics={diagnosticsWith()} />);
  expect(await screen.findByTestId('db-backup-empty')).toBeInTheDocument();
  expect(screen.queryByTestId('db-backup-error')).not.toBeInTheDocument();
});

test('展示本次启动的损坏恢复告知，缺少或失败时静默不显示', async () => {
  const info = {
    quarantinedFile: 'corrupt-20261227T090000000Z.db',
    rebuiltNotes: 3,
    rebuiltVersions: 3,
    recoveredAt: '2026-12-27T09:00:00+08:00',
  };
  const recoveryNotice = vi.fn(async () => info);
  const { unmount } = render(
    <DiagnosticsBackups
      diagnostics={diagnosticsWith({ listDbBackups: vi.fn(async () => []), recoveryNotice })}
    />,
  );
  const notice = await screen.findByTestId('db-recovery-notice');
  expect(notice).toHaveTextContent('corrupt-20261227T090000000Z.db');
  expect(notice).toHaveTextContent('重建 3 篇笔记');
  unmount();

  const failing = vi.fn(async () => {
    throw new Error('读取失败');
  });
  render(
    <DiagnosticsBackups
      diagnostics={diagnosticsWith({
        listDbBackups: vi.fn(async () => []),
        recoveryNotice: failing,
      })}
    />,
  );
  await vi.waitFor(() => expect(failing).toHaveBeenCalled());
  expect(screen.queryByTestId('db-recovery-notice')).not.toBeInTheDocument();
});

test('错误横幅展示错误码人话与查看帮助，详情主目录路径脱敏', async () => {
  const onOpenExternal = vi.fn();
  const listDbBackups = vi.fn(async () => {
    throw Object.assign(new Error('无法读取 /Users/alice/Documents/vault.db'), {
      code: 'INTERNAL',
    });
  });
  render(
    <DiagnosticsBackups
      diagnostics={diagnosticsWith({ listDbBackups })}
      onOpenExternal={onOpenExternal}
    />,
  );
  const alert = await screen.findByTestId('db-backup-error');
  expect(alert).toHaveTextContent('INTERNAL');
  expect(alert).toHaveTextContent('内部错误，请稍后重试');
  expect(alert).toHaveTextContent('<home>/Documents/vault.db');
  expect(alert).not.toHaveTextContent('/Users/alice');
  await userEvent.click(screen.getByTestId('error-help'));
  expect(onOpenExternal).toHaveBeenCalledWith(
    'https://github.com/TheViviana/Touchstone/blob/main/docs/10-TROUBLESHOOTING.md#其它',
  );
});
