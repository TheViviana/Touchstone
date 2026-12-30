import type { MessageKey } from '@kernel';
import type { DbBackupEntry, DbRecoveryInfo, DiagnosticsService } from '@services';
import { useCallback, useEffect, useState } from 'react';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { errorHelpHandler } from '../shell/error-help';
import type { BannerError } from './diagnostics-utils';
import { toBannerError } from './diagnostics-utils';

const KIND_KEY: Record<string, MessageKey> = {
  state: 'settings.diagnostics.backups.kind.state',
  corrupt: 'settings.diagnostics.backups.kind.corrupt',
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
  const t = useT();
  const locale = useLocale();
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
      const mapped = toBannerError(failure, t, 'settings.diagnostics.backups.actionFailed', locale);
      if (mapped.code === 'STATE_INVALID') {
        setBackups([]);
      } else {
        setError(mapped);
      }
    } finally {
      setLoading(false);
    }
  }, [diagnostics, t, locale]);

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
      setMessage(t('settings.diagnostics.backups.restored', { name: result.restored }));
      await refresh();
    } catch (failure) {
      setError(toBannerError(failure, t, 'settings.diagnostics.backups.actionFailed', locale));
    } finally {
      setRestoring('');
    }
  }

  return (
    <>
      <p className="settings-card__title" data-testid="db-backups-title">
        {t('settings.diagnostics.backups.title')}
      </p>
      {recovery ? (
        <p className="settings-diagnostics__line" data-testid="db-recovery-notice" role="status">
          {t('settings.diagnostics.backups.recoveryPrefix')}
          <code>{recovery.quarantinedFile}</code>
          {t('settings.diagnostics.backups.recoverySuffix', {
            count: recovery.rebuiltNotes,
            time: recovery.recoveredAt,
          })}
        </p>
      ) : null}
      <button
        type="button"
        className="button button--ghost settings-diagnostics__rebuild"
        data-testid="db-backup-refresh"
        disabled={loading}
        onClick={() => void refresh()}
      >
        {loading
          ? t('settings.diagnostics.panel.loading')
          : t('settings.diagnostics.backups.refresh')}
      </button>
      {error ? (
        <ErrorBanner
          testId="db-backup-error"
          code={error.code}
          message={error.message ?? ''}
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
          {t('settings.diagnostics.backups.empty')}
        </p>
      ) : null}
      {backups.length > 0 ? (
        <ul className="settings-diagnostics__list" data-testid="db-backup-list">
          {backups.slice(0, 20).map((entry) => {
            const kindKey = KIND_KEY[entry.kind];
            return (
              <li
                key={entry.name}
                className="settings-diagnostics__item"
                data-testid="db-backup-item"
              >
                <span>
                  {t('settings.diagnostics.backups.entry', {
                    name: entry.name,
                    kind: kindKey ? t(kindKey) : entry.kind,
                    time: entry.modifiedAt,
                    size: entry.size,
                  })}
                </span>
                {entry.kind === 'state' ? (
                  <button
                    type="button"
                    className="button button--ghost"
                    data-testid={`db-backup-restore-${entry.name}`}
                    disabled={restoring === entry.name}
                    onClick={() => void restore(entry.name)}
                  >
                    {restoring === entry.name
                      ? t('settings.diagnostics.panel.restoring')
                      : t('settings.diagnostics.panel.restore')}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </>
  );
}
