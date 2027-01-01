import type { RollbackInfo, UpdateInfo, UpdateProgress, UpdaterService } from '@services';
import { useCallback, useEffect, useState } from 'react';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { errorHelpHandler } from '../shell/error-help';
import type { BannerError } from './diagnostics-utils';
import { toBannerError } from './diagnostics-utils';
import type { PrefStorage } from './prefs';
import { readStartupUpdateCheck, writeStartupUpdateCheck } from './prefs';

type UpdatePhase = 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'ready' | 'error';

export interface UpdatePanelProps {
  updater: UpdaterService;
  /** 偏好存储注入（测试用）：不传走界面层唯一入口 prefs.ts 的 localStorage。 */
  storage?: PrefStorage | null;
  /** 外链打开（查看帮助）；未注入时不渲染「查看帮助」按钮。 */
  onOpenExternal?: (url: string) => void;
}

/**
 * 设置 → 诊断与维护 的「应用更新」区块（T3 · D3/D4，ADR 0075）：
 * 手动检查更新、显示新版本说明与下载进度、下载完成后由用户点「重启并更新」生效；
 * 「启动时检查更新」默认关；存在上一版备份时提供二次确认的手动回滚入口。仅复用既有样式 class。
 */
export function UpdatePanel({ updater, storage, onOpenExternal }: UpdatePanelProps) {
  const t = useT();
  const locale = useLocale();
  const [currentVersion, setCurrentVersion] = useState('');
  const [phase, setPhase] = useState<UpdatePhase>('idle');
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [error, setError] = useState<BannerError | null>(null);
  const [startupCheck, setStartupCheck] = useState(() => readStartupUpdateCheck(storage));
  const [prefMessage, setPrefMessage] = useState('');
  const [rollback, setRollback] = useState<RollbackInfo | null>(null);
  const [rollbackConfirm, setRollbackConfirm] = useState(false);
  const [rollbackBusy, setRollbackBusy] = useState(false);
  const [rollbackMessage, setRollbackMessage] = useState('');
  const [rollbackError, setRollbackError] = useState<BannerError | null>(null);

  const loadBasics = useCallback(async () => {
    try {
      setCurrentVersion(await updater.currentVersion());
    } catch (failure) {
      setError(toBannerError(failure, t, 'settings.diagnostics.update.checkFailed', locale));
    }
    try {
      setRollback(await updater.rollbackInfo());
    } catch {
      setRollback({ available: false });
    }
  }, [updater, t, locale]);

  useEffect(() => {
    void loadBasics();
  }, [loadBasics]);

  async function runCheck(): Promise<void> {
    setPhase('checking');
    setError(null);
    setInfo(null);
    setProgress(null);
    try {
      const result = await updater.check();
      setInfo(result);
      if (result.currentVersion && result.currentVersion.trim() !== '') {
        setCurrentVersion(result.currentVersion);
      }
      setPhase(result.available ? 'available' : 'latest');
    } catch (failure) {
      setError(toBannerError(failure, t, 'settings.diagnostics.update.checkFailed', locale));
      setPhase('error');
    }
  }

  async function runDownload(): Promise<void> {
    setPhase('downloading');
    setError(null);
    setProgress(null);
    try {
      await updater.download((step) => setProgress(step));
      setPhase('ready');
    } catch (failure) {
      setError(toBannerError(failure, t, 'settings.diagnostics.update.downloadFailed', locale));
      setPhase('error');
    }
  }

  async function runRelaunch(): Promise<void> {
    setError(null);
    try {
      await updater.relaunch();
    } catch (failure) {
      setError(toBannerError(failure, t, 'settings.diagnostics.update.relaunchFailed', locale));
    }
  }

  async function runRollback(): Promise<void> {
    if (!rollbackConfirm) {
      setRollbackConfirm(true);
      setRollbackMessage('');
      setRollbackError(null);
      return;
    }
    setRollbackBusy(true);
    setRollbackError(null);
    setRollbackMessage('');
    try {
      const result = await updater.rollback();
      setRollbackMessage(
        t('settings.diagnostics.update.rollbackDone', { version: result.version }),
      );
      setRollbackConfirm(false);
      await updater.relaunch();
    } catch (failure) {
      setRollbackError(
        toBannerError(failure, t, 'settings.diagnostics.update.rollbackFailed', locale),
      );
    } finally {
      setRollbackBusy(false);
    }
  }

  function toggleStartupCheck(enabled: boolean): void {
    setStartupCheck(enabled);
    writeStartupUpdateCheck(enabled, storage);
    setPrefMessage(
      enabled ? t('settings.diagnostics.update.prefOn') : t('settings.diagnostics.update.prefOff'),
    );
  }

  const busy = phase === 'checking' || phase === 'downloading';
  const percentText =
    progress?.percent !== undefined
      ? `${Math.round(progress.percent)}%`
      : progress !== null
        ? t('settings.diagnostics.update.bytes', { bytes: progress.downloaded })
        : '';

  return (
    <section
      className="settings-card"
      data-testid="update-panel"
      data-search-anchor="card-update"
      aria-label={t('settings.diagnostics.update.title')}
    >
      <div className="settings-card__head">
        <h3 className="settings-card__title">{t('settings.diagnostics.update.title')}</h3>
        <p className="settings-card__desc">
          {t('settings.diagnostics.update.desc')}{' '}
          <code data-testid="update-current-version">
            {currentVersion || t('settings.diagnostics.panel.loading')}
          </code>
        </p>
      </div>
      {rollback?.rolledBackTo ? (
        <p className="settings-diagnostics__line" data-testid="update-rolled-back" role="status">
          {t('settings.diagnostics.update.rolledBackPrefix')}
          <code>{rollback.rolledBackTo}</code>
          {t('settings.diagnostics.update.rolledBackSuffix')}
        </p>
      ) : null}
      {rollback?.failureReason ? (
        <p
          className="settings-diagnostics__line"
          data-testid="update-rollback-failure"
          role="status"
        >
          {t('settings.diagnostics.update.rollbackFailure', { reason: rollback.failureReason })}
        </p>
      ) : null}
      <div className="settings-inline-actions">
        <button
          type="button"
          className="button button--accent"
          data-testid="update-check"
          disabled={busy}
          onClick={() => void runCheck()}
        >
          {phase === 'checking'
            ? t('settings.diagnostics.update.checking')
            : t('settings.diagnostics.update.check')}
        </button>
        {phase === 'latest' ? (
          <span className="settings-hint" data-testid="update-status" role="status">
            {t('settings.diagnostics.update.latest')}
          </span>
        ) : null}
        {phase === 'downloading' ? (
          <span className="settings-hint" data-testid="update-progress" role="status">
            {t('settings.diagnostics.update.downloading', { progress: percentText })}
          </span>
        ) : null}
        {phase === 'ready' ? (
          <span className="settings-hint" data-testid="update-status" role="status">
            {t('settings.diagnostics.update.readyHint')}
          </span>
        ) : null}
      </div>
      {phase === 'available' && info?.version ? (
        <div className="settings-diagnostics__result" data-testid="update-available" role="status">
          <p>
            {t('settings.diagnostics.update.foundVersion')}
            <strong>{info.version}</strong>
            {info.publishedAt
              ? t('settings.diagnostics.update.publishedAt', { date: info.publishedAt })
              : ''}
          </p>
          {info.notes ? <p data-testid="update-notes">{info.notes}</p> : null}
          <div className="settings-inline-actions">
            <button
              type="button"
              className="button button--ghost"
              data-testid="update-download"
              onClick={() => void runDownload()}
            >
              {t('settings.diagnostics.update.download')}
            </button>
          </div>
        </div>
      ) : null}
      {phase === 'ready' ? (
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--accent"
            data-testid="update-restart"
            onClick={() => void runRelaunch()}
          >
            {t('settings.diagnostics.update.restartAndUpdate')}
          </button>
        </div>
      ) : null}
      {error ? (
        <>
          <ErrorBanner
            testId="update-error"
            code={error.code}
            message={error.message ?? ''}
            detail={error.detail}
            onHelp={errorHelpHandler(error.code, onOpenExternal)}
          />
          <div className="settings-inline-actions">
            <button
              type="button"
              className="button button--ghost"
              data-testid="update-retry"
              disabled={busy}
              onClick={() => void runCheck()}
            >
              {t('settings.diagnostics.update.retry')}
            </button>
          </div>
        </>
      ) : null}

      <label className="settings-switch">
        <input
          type="checkbox"
          data-testid="update-startup-check"
          checked={startupCheck}
          onChange={(event) => toggleStartupCheck(event.target.checked)}
        />
        <span>
          <span className="settings-switch__title">
            {t('settings.diagnostics.update.startupTitle')}
          </span>
          <span className="settings-switch__desc">
            {t('settings.diagnostics.update.startupDesc')}
          </span>
        </span>
      </label>
      {prefMessage ? (
        <p className="settings-diagnostics__line" data-testid="update-pref-message" role="status">
          {prefMessage}
        </p>
      ) : null}

      <div className="settings-inline-actions">
        <button
          type="button"
          className={`button ${rollbackConfirm ? 'button--danger' : 'button--ghost'}`}
          data-testid="update-rollback"
          disabled={!rollback?.available || rollbackBusy}
          onClick={() => void runRollback()}
        >
          {rollbackBusy
            ? t('settings.diagnostics.update.rollingBack')
            : rollbackConfirm
              ? t('settings.diagnostics.update.confirmRollback', {
                  version: rollback?.version ?? t('settings.diagnostics.update.previousVersion'),
                })
              : rollback?.version
                ? t('settings.diagnostics.update.rollbackToWithVersion', {
                    version: rollback.version,
                  })
                : t('settings.diagnostics.update.rollbackTo')}
        </button>
        {rollbackConfirm ? (
          <button
            type="button"
            className="button button--ghost"
            data-testid="update-rollback-cancel"
            disabled={rollbackBusy}
            onClick={() => setRollbackConfirm(false)}
          >
            {t('common.cancel')}
          </button>
        ) : null}
        <span className="settings-hint" data-testid="update-rollback-hint">
          {rollback?.available
            ? t('settings.diagnostics.update.rollbackHintAvailable')
            : t('settings.diagnostics.update.rollbackHintUnavailable')}
        </span>
      </div>
      {rollbackError ? (
        <ErrorBanner
          testId="update-rollback-error"
          code={rollbackError.code}
          message={rollbackError.message ?? ''}
          detail={rollbackError.detail}
          onHelp={errorHelpHandler(rollbackError.code, onOpenExternal)}
        />
      ) : null}
      {rollbackMessage ? (
        <p
          className="settings-diagnostics__line"
          data-testid="update-rollback-message"
          role="status"
        >
          {rollbackMessage}
        </p>
      ) : null}
    </section>
  );
}
