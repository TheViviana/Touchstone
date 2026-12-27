import { toTouchstoneError } from '@kernel';
import type { RollbackInfo, UpdateInfo, UpdateProgress, UpdaterService } from '@services';
import { useCallback, useEffect, useState } from 'react';
import { ErrorBanner } from '../shell/ErrorBanner';
import { errorHelpHandler } from '../shell/error-help';
import type { PrefStorage } from './prefs';
import { readStartupUpdateCheck, writeStartupUpdateCheck } from './prefs';

interface BannerError {
  code: string;
  detail: string;
}

function toBannerError(error: unknown): BannerError {
  const mapped = toTouchstoneError(error);
  return {
    code: mapped.code,
    detail: error instanceof Error && error.message ? error.message : mapped.message,
  };
}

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
      setError(toBannerError(failure));
    }
    try {
      setRollback(await updater.rollbackInfo());
    } catch {
      setRollback({ available: false });
    }
  }, [updater]);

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
      setError(toBannerError(failure));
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
      setError(toBannerError(failure));
      setPhase('error');
    }
  }

  async function runRelaunch(): Promise<void> {
    setError(null);
    try {
      await updater.relaunch();
    } catch (failure) {
      setError(toBannerError(failure));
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
      setRollbackMessage(`已回滚到 ${result.version}，正在重启…`);
      setRollbackConfirm(false);
      await updater.relaunch();
    } catch (failure) {
      setRollbackError(toBannerError(failure));
    } finally {
      setRollbackBusy(false);
    }
  }

  function toggleStartupCheck(enabled: boolean): void {
    setStartupCheck(enabled);
    writeStartupUpdateCheck(enabled, storage);
    setPrefMessage(
      enabled ? '已开启，下次启动时静默检查（仅提示，不自动下载）' : '已关闭启动时检查',
    );
  }

  const busy = phase === 'checking' || phase === 'downloading';
  const percentText =
    progress?.percent !== undefined
      ? `${Math.round(progress.percent)}%`
      : progress !== null
        ? `${progress.downloaded} 字节`
        : '';

  return (
    <section className="settings-card" data-testid="update-panel" aria-label="应用更新">
      <div className="settings-card__head">
        <h3 className="settings-card__title">应用更新</h3>
        <p className="settings-card__desc">
          手动检查 GitHub Releases 上的新版本，经 minisign
          签名校验后下载安装；不会静默下载或自动重启。 当前版本：
          <code data-testid="update-current-version">{currentVersion || '读取中…'}</code>
        </p>
      </div>
      {rollback?.rolledBackTo ? (
        <p className="settings-diagnostics__line" data-testid="update-rolled-back" role="status">
          已回滚到上一版本 <code>{rollback.rolledBackTo}</code>。
        </p>
      ) : null}
      {rollback?.failureReason ? (
        <p
          className="settings-diagnostics__line"
          data-testid="update-rollback-failure"
          role="status"
        >
          自动回滚未完成：{rollback.failureReason}；可先手动重启应用或检查应用目录写权限。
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
          {phase === 'checking' ? '检查中…' : '检查更新'}
        </button>
        {phase === 'latest' ? (
          <span className="settings-hint" data-testid="update-status" role="status">
            当前已是最新版本。
          </span>
        ) : null}
        {phase === 'downloading' ? (
          <span className="settings-hint" data-testid="update-progress" role="status">
            下载中 {percentText}
          </span>
        ) : null}
        {phase === 'ready' ? (
          <span className="settings-hint" data-testid="update-status" role="status">
            更新已下载，点击「重启并更新」后生效。
          </span>
        ) : null}
      </div>
      {phase === 'available' && info?.version ? (
        <div className="settings-diagnostics__result" data-testid="update-available" role="status">
          <p>
            发现新版本 <strong>{info.version}</strong>
            {info.publishedAt ? `（${info.publishedAt}）` : ''}
          </p>
          {info.notes ? <p data-testid="update-notes">{info.notes}</p> : null}
          <div className="settings-inline-actions">
            <button
              type="button"
              className="button button--ghost"
              data-testid="update-download"
              onClick={() => void runDownload()}
            >
              下载更新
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
            重启并更新
          </button>
        </div>
      ) : null}
      {error ? (
        <>
          <ErrorBanner
            testId="update-error"
            code={error.code}
            message="更新失败"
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
              重试检查
            </button>
          </div>
        </>
      ) : null}

      <label className="settings-field">
        <span>
          <input
            type="checkbox"
            data-testid="update-startup-check"
            checked={startupCheck}
            onChange={(event) => toggleStartupCheck(event.target.checked)}
          />{' '}
          启动时检查更新（默认关闭；开启后仅静默检查并提示，不自动下载、不自动重启）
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
            ? '回滚中…'
            : rollbackConfirm
              ? `确认回滚到 ${rollback?.version ?? '上一版本'}`
              : `回滚到上一版本${rollback?.version ? `（${rollback.version}）` : ''}`}
        </button>
        {rollbackConfirm ? (
          <button
            type="button"
            className="button button--ghost"
            data-testid="update-rollback-cancel"
            disabled={rollbackBusy}
            onClick={() => setRollbackConfirm(false)}
          >
            取消
          </button>
        ) : null}
        <span className="settings-hint" data-testid="update-rollback-hint">
          {rollback?.available
            ? '回滚会保留当前工作区与数据，但旧版本遇到新数据库时仍会明确拒绝写入。'
            : '暂无可回滚的上一版本应用包。'}
        </span>
      </div>
      {rollbackError ? (
        <ErrorBanner
          testId="update-rollback-error"
          code={rollbackError.code}
          message="回滚失败"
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
