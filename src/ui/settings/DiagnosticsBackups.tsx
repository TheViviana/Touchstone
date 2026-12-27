import { toTouchstoneError } from '@kernel';
import type { DbBackupEntry, DbRecoveryInfo, DiagnosticsService } from '@services';
import { useCallback, useEffect, useState } from 'react';
import { ErrorBanner } from '../shell/ErrorBanner';
import { errorHelpHandler } from '../shell/error-help';

interface BannerError {
  detail: string;
  code: string;
}

function toBannerError(error: unknown): BannerError {
  const mapped = toTouchstoneError(error);
  return { detail: error instanceof Error ? error.message : String(error), code: mapped.code };
}

const KIND_LABEL: Record<string, string> = {
  state: '自动备份',
  corrupt: '损坏隔离（仅保留供排查）',
};

/**
 * 设置 → 诊断与维护 的「数据库备份与恢复」区块（ADR 0074）：
 * 展示本次启动的损坏恢复告知，列出 state-*.db / corrupt-*.db 备份，并允许恢复 state 备份。
 */
export function DiagnosticsBackups({
  diagnostics,
  onOpenExternal,
}: {
  diagnostics: DiagnosticsService;
  onOpenExternal?: (url: string) => void;
}) {
  const [backups, setBackups] = useState<DbBackupEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [restoring, setRestoring] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<BannerError | null>(null);
  const [recovery, setRecovery] = useState<DbRecoveryInfo | null>(null);

  const refresh = useCallback(async () => {
    if (!diagnostics.listDbBackups) {
      setBackups([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setBackups(await diagnostics.listDbBackups());
    } catch (failure) {
      const mapped = toBannerError(failure);
      if (mapped.code === 'STATE_INVALID') {
        setBackups([]);
      } else {
        setError(mapped);
      }
    } finally {
      setLoading(false);
    }
  }, [diagnostics]);

  const loadRecovery = useCallback(async () => {
    if (!diagnostics.recoveryNotice) {
      setRecovery(null);
      return;
    }
    try {
      setRecovery(await diagnostics.recoveryNotice());
    } catch {
      setRecovery(null);
    }
  }, [diagnostics]);

  useEffect(() => {
    void refresh();
    void loadRecovery();
  }, [refresh, loadRecovery]);

  async function restore(name: string): Promise<void> {
    if (restoring !== '' || !diagnostics.restoreDbBackup) return;
    setRestoring(name);
    setError(null);
    setMessage('');
    try {
      const result = await diagnostics.restoreDbBackup(name);
      setMessage(`已恢复备份 ${result.restored}，请重启应用生效`);
      await refresh();
    } catch (failure) {
      setError(toBannerError(failure));
    } finally {
      setRestoring('');
    }
  }

  return (
    <>
      <p className="settings-card__title" data-testid="db-backups-title">
        数据库备份与恢复
      </p>
      {recovery ? (
        <p className="settings-diagnostics__line" data-testid="db-recovery-notice" role="status">
          检测到数据库损坏，已隔离为 <code>{recovery.quarantinedFile}</code> 并从 Markdown 重建{' '}
          {recovery.rebuiltNotes} 篇笔记（{recovery.recoveredAt}）；损坏文件保留在
          .touchstone/backups/ 供排查。
        </p>
      ) : null}
      <button
        type="button"
        className="button button--ghost settings-diagnostics__rebuild"
        data-testid="db-backup-refresh"
        disabled={loading}
        onClick={() => void refresh()}
      >
        {loading ? '读取中…' : '刷新数据库备份'}
      </button>
      {error ? (
        <ErrorBanner
          testId="db-backup-error"
          code={error.code}
          message="数据库备份操作失败"
          detail={error.detail}
          onHelp={errorHelpHandler(error.code, onOpenExternal)}
        />
      ) : null}
      {message ? (
        <p className="settings-diagnostics__line" data-testid="db-backup-message" role="status">
          {message}
        </p>
      ) : null}
      {backups.length === 0 && !loading ? (
        <p className="settings-diagnostics__line" data-testid="db-backup-empty">
          暂无数据库备份。
        </p>
      ) : null}
      {backups.length > 0 ? (
        <ul className="settings-diagnostics__list" data-testid="db-backup-list">
          {backups.slice(0, 20).map((entry) => (
            <li
              key={entry.name}
              className="settings-diagnostics__item"
              data-testid="db-backup-item"
            >
              <span>
                {entry.name} · {KIND_LABEL[entry.kind] ?? entry.kind} · {entry.modifiedAt} ·{' '}
                {entry.size} 字节
              </span>
              {entry.kind === 'state' ? (
                <button
                  type="button"
                  className="button button--ghost"
                  data-testid={`db-backup-restore-${entry.name}`}
                  disabled={restoring === entry.name}
                  onClick={() => void restore(entry.name)}
                >
                  {restoring === entry.name ? '恢复中…' : '恢复'}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
