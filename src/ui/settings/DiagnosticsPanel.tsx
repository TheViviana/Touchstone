import { buildHealthReport, toTouchstoneError } from '@kernel';
import type { HealthActionKind } from '@kernel';
import type {
  DbBackupEntry,
  DbRebuildResult,
  DbRecoveryInfo,
  DiagnosticsService,
  IntegrityReport,
  RagAdminService,
  RollbackInfo,
  TrashEntry,
  UpdaterService,
} from '@services';
import { useCallback, useEffect, useState } from 'react';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { errorHelpHandler } from '../shell/error-help';
import type { BannerError, DiagnosticsSnapshotLike } from './diagnostics-utils';
import { healthLabel, moduleSummary, settle, toBannerError } from './diagnostics-utils';
import { DiagnosticsBackups } from './DiagnosticsBackups';
import { DiagnosticsTrash, IntegrityReportView } from './DiagnosticsResults';
import { HealthOverview } from './HealthOverview';
import { UpdatePanel } from './UpdatePanel';

export interface DiagnosticsPanelProps {
  diagnostics: DiagnosticsService;
  /** 应用更新服务（ADR 0075）；未注入（浏览器预览/组件测试）时不渲染更新区。 */
  updater?: UpdaterService;
  /** 外链打开（查看帮助）；未注入时不渲染「查看帮助」按钮。 */
  onOpenExternal?: (url: string) => void;
  /** 检索引擎维护（体检总览的「重建索引」动作）；未注入时不渲染该动作按钮。 */
  ragAdmin?: RagAdminService;
}

/**
 * 设置窗口里的「诊断与维护」页（ADR 0035；T4 · E1 顶部体检总览）：
 * 展示三个服务健康、索引漂移、工作区路径、日志位置与模块清单，并可触发从 Markdown 重建数据库。
 */
export function DiagnosticsPanel({
  diagnostics,
  updater,
  onOpenExternal,
  ragAdmin,
}: DiagnosticsPanelProps) {
  const t = useT();
  const locale = useLocale();
  const [snapshot, setSnapshot] = useState<DiagnosticsSnapshotLike | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<BannerError | null>(null);
  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildResult, setRebuildResult] = useState<DbRebuildResult | null>(null);
  const [rebuildError, setRebuildError] = useState<BannerError | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportPath, setExportPath] = useState('');
  const [exportError, setExportError] = useState<BannerError | null>(null);
  const [checkingIntegrity, setCheckingIntegrity] = useState(false);
  const [integrity, setIntegrity] = useState<IntegrityReport | null>(null);
  const [integrityChecked, setIntegrityChecked] = useState(false);
  const [integrityError, setIntegrityError] = useState<BannerError | null>(null);
  const [trashEntries, setTrashEntries] = useState<TrashEntry[]>([]);
  const [trashLoading, setTrashLoading] = useState(false);
  const [restoringId, setRestoringId] = useState('');
  const [trashMessage, setTrashMessage] = useState('');
  const [trashError, setTrashError] = useState<BannerError | null>(null);
  const [healthReady, setHealthReady] = useState(false);
  const [healthBackups, setHealthBackups] = useState<{
    entries: DbBackupEntry[];
    failed: boolean;
  }>({ entries: [], failed: false });
  const [healthRecovery, setHealthRecovery] = useState<{
    info: DbRecoveryInfo | null;
    failed: boolean;
  }>({ info: null, failed: false });
  const [healthUpdater, setHealthUpdater] = useState<{
    info: RollbackInfo | null;
    failed: boolean;
  } | null>(updater ? { info: null, failed: false } : null);
  const [indexBusy, setIndexBusy] = useState(false);
  const [indexMessage, setIndexMessage] = useState('');
  const [indexError, setIndexError] = useState<BannerError | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const snapshotTask = settle(diagnostics.snapshot(locale));
    const integrityTask =
      diagnostics.supportsIntegrity === false
        ? Promise.resolve(null)
        : settle(diagnostics.checkIntegrity());
    const backupsTask = diagnostics.listDbBackups
      ? settle(diagnostics.listDbBackups())
      : Promise.resolve(null);
    const recoveryTask = diagnostics.recoveryNotice
      ? settle(diagnostics.recoveryNotice())
      : Promise.resolve(null);
    const rollbackTask = updater ? settle(updater.rollbackInfo()) : Promise.resolve(null);
    const [snap, integ, backups, recovery, rollback] = await Promise.all([
      snapshotTask,
      integrityTask,
      backupsTask,
      recoveryTask,
      rollbackTask,
    ]);

    if (snap.ok) setSnapshot(snap.value ?? null);
    else
      setLoadError(toBannerError(snap.error, t, 'settings.diagnostics.panel.detectFailed', locale));

    if (integ === null) {
      setIntegrity(null);
      setIntegrityError(null);
      setIntegrityChecked(false);
    } else if (integ.ok) {
      setIntegrity(integ.value);
      setIntegrityError(null);
      setIntegrityChecked(true);
    } else {
      setIntegrity(null);
      setIntegrityError(
        toBannerError(integ.error, t, 'settings.diagnostics.panel.checkFailed', locale),
      );
      setIntegrityChecked(true);
    }

    if (backups !== null) {
      if (backups.ok) setHealthBackups({ entries: backups.value, failed: false });
      else
        setHealthBackups({
          entries: [],
          failed: toTouchstoneError(backups.error).code !== 'STATE_INVALID',
        });
    }
    if (recovery !== null) {
      if (recovery.ok) setHealthRecovery({ info: recovery.value, failed: false });
      else
        setHealthRecovery({
          info: null,
          failed: toTouchstoneError(recovery.error).code !== 'STATE_INVALID',
        });
    }
    if (rollback !== null && updater) {
      setHealthUpdater(
        rollback.ok ? { info: rollback.value, failed: false } : { info: null, failed: true },
      );
    }
    setLoading(false);
    setHealthReady(true);
  }, [diagnostics, updater, t, locale]);

  const refreshTrash = useCallback(async () => {
    if (!diagnostics.listTrash) {
      setTrashEntries([]);
      setTrashLoading(false);
      return;
    }
    setTrashLoading(true);
    setTrashError(null);
    try {
      setTrashEntries(await diagnostics.listTrash());
    } catch (error) {
      const failure = toBannerError(error, t, 'settings.diagnostics.trash.actionFailed', locale);
      if (failure.code === 'STATE_INVALID') {
        setTrashEntries([]);
      } else {
        setTrashError(failure);
      }
    } finally {
      setTrashLoading(false);
    }
  }, [diagnostics, t, locale]);

  useEffect(() => {
    void refresh();
    void refreshTrash();
  }, [refresh, refreshTrash]);

  async function rebuild(): Promise<void> {
    if (rebuilding) return;
    setRebuilding(true);
    setRebuildError(null);
    setRebuildResult(null);
    try {
      setRebuildResult(await diagnostics.rebuildDatabase());
    } catch (error) {
      setRebuildError(toBannerError(error, t, 'settings.diagnostics.panel.rebuildFailed', locale));
    } finally {
      setRebuilding(false);
    }
  }

  async function checkIntegrity(): Promise<void> {
    if (checkingIntegrity) return;
    setCheckingIntegrity(true);
    setIntegrityError(null);
    setIntegrity(null);
    try {
      setIntegrity(await diagnostics.checkIntegrity());
      setIntegrityChecked(true);
    } catch (error) {
      setIntegrityError(toBannerError(error, t, 'settings.diagnostics.panel.checkFailed', locale));
      setIntegrityChecked(true);
    } finally {
      setCheckingIntegrity(false);
    }
  }

  async function exportBundle(): Promise<void> {
    if (exporting) return;
    setExporting(true);
    setExportError(null);
    setExportPath('');
    try {
      setExportPath(await diagnostics.exportBundle());
    } catch (error) {
      setExportError(toBannerError(error, t, 'settings.diagnostics.panel.exportFailed', locale));
    } finally {
      setExporting(false);
    }
  }

  async function rebuildIndexFromHealth(): Promise<void> {
    if (!ragAdmin || indexBusy) return;
    setIndexBusy(true);
    setIndexError(null);
    setIndexMessage('');
    try {
      const result = await ragAdmin.rebuild();
      await ragAdmin.reload();
      setIndexMessage(
        typeof result.chunks === 'number'
          ? t('settings.diagnostics.panel.indexRebuiltReloadedWithChunks', {
              count: result.chunks,
            })
          : t('settings.diagnostics.panel.indexRebuiltReloaded'),
      );
      await refresh();
    } catch (error) {
      setIndexError(
        toBannerError(error, t, 'settings.diagnostics.panel.indexRebuildFailed', locale),
      );
    } finally {
      setIndexBusy(false);
    }
  }

  async function handleHealthAction(kind: HealthActionKind): Promise<void> {
    if (kind === 'refresh') {
      await refresh();
    } else if (kind === 'export') {
      await exportBundle();
    } else if (kind === 'check-integrity') {
      await checkIntegrity();
    } else if (kind === 'rebuild-index') {
      await rebuildIndexFromHealth();
    } else if (kind === 'view-backups') {
      document
        .querySelector('[data-testid="db-backups-title"]')
        ?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    } else {
      document
        .querySelector('[data-testid="update-panel"]')
        ?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    }
  }

  async function restoreTrash(id: string): Promise<void> {
    if (restoringId !== '' || !diagnostics.restoreTrash) return;
    setRestoringId(id);
    setTrashError(null);
    setTrashMessage('');
    try {
      const result = await diagnostics.restoreTrash(id);
      setTrashMessage(t('settings.diagnostics.trash.restored', { path: result.path }));
      await refreshTrash();
    } catch (error) {
      setTrashError(toBannerError(error, t, 'settings.diagnostics.trash.actionFailed', locale));
    } finally {
      setRestoringId('');
    }
  }

  const helpFor = (code: string) => errorHelpHandler(code, onOpenExternal);
  const disabledHealthActions: HealthActionKind[] = [
    ...(ragAdmin ? [] : (['rebuild-index'] as HealthActionKind[])),
    ...(diagnostics.supportsIntegrity === false ? (['check-integrity'] as HealthActionKind[]) : []),
  ];

  return (
    <section
      className="settings-diagnostics"
      data-testid="diagnostics"
      aria-label={t('settings.diagnostics.panel.aria')}
    >
      {healthReady ? (
        <HealthOverview
          report={buildHealthReport(
            {
              snapshot,
              integrity: {
                checked: integrityChecked,
                failed: integrityError !== null,
                report: integrity,
              },
              recovery: healthRecovery,
              backups: healthBackups,
              updater: healthUpdater,
              now: snapshot?.checkedAt ?? new Date().toISOString(),
            },
            locale,
          )}
          onAction={(kind) => void handleHealthAction(kind)}
          disabledActions={disabledHealthActions}
        />
      ) : null}
      {indexError ? (
        <ErrorBanner
          testId="rag-index-error"
          code={indexError.code}
          message={indexError.message ?? ''}
          detail={indexError.detail}
          onHelp={helpFor(indexError.code)}
        />
      ) : null}
      {indexMessage ? (
        <p className="settings-diagnostics__line" data-testid="rag-index-message" role="status">
          {indexMessage}
        </p>
      ) : null}
      <div className="settings-diagnostics__head">
        <p className="settings-card__title">{t('settings.diagnostics.panel.systemStatus')}</p>
        <button
          type="button"
          className="button button--ghost settings-diagnostics__refresh"
          data-testid="diagnostics-refresh"
          disabled={loading}
          onClick={() => void refresh()}
        >
          {loading ? t('settings.diagnostics.panel.detecting') : t('common.refresh')}
        </button>
      </div>
      {loadError ? (
        <ErrorBanner
          testId="diagnostics-error"
          code={loadError.code}
          message={loadError.message ?? ''}
          detail={loadError.detail}
          onHelp={helpFor(loadError.code)}
        />
      ) : null}
      {snapshot ? (
        <>
          <ul className="settings-diagnostics__list" data-testid="service-health-list">
            {snapshot.services.map((service) => (
              <li
                key={service.id}
                className="settings-diagnostics__item"
                data-testid={`service-health-${service.id}`}
              >
                <span
                  className={`settings-diagnostics__dot settings-diagnostics__dot--${service.status}`}
                  aria-hidden="true"
                />
                <span>
                  {t('settings.diagnostics.panel.serviceLine', {
                    name: service.name,
                    label: healthLabel(service.status, t),
                    detail: service.detail,
                  })}
                </span>
              </li>
            ))}
          </ul>
          <p className="settings-diagnostics__line" data-testid="diagnostics-index">
            {t('settings.diagnostics.panel.indexLine', {
              value:
                snapshot.index.drift === null
                  ? t('settings.diagnostics.panel.driftUnknown')
                  : snapshot.index.drift
                    ? t('settings.diagnostics.panel.driftYes')
                    : t('settings.diagnostics.panel.driftNo'),
              detail: snapshot.index.detail,
            })}
          </p>
          <p className="settings-diagnostics__line" data-testid="workspace-path">
            {t('settings.diagnostics.panel.workspace')}
            <code>{snapshot.workspacePath}</code>
          </p>
          <p className="settings-diagnostics__line" data-testid="logs-path">
            {t('settings.diagnostics.panel.logs')}
            <code>{snapshot.logsPath}</code>
          </p>
          {snapshot.privacy ? (
            <p className="settings-diagnostics__line" data-testid="privacy-stats">
              {t('settings.diagnostics.panel.privacy', {
                total: snapshot.privacy.total,
                email: snapshot.privacy.counts.email,
                phone: snapshot.privacy.counts.phone,
                ipv4: snapshot.privacy.counts.ipv4,
                secret: snapshot.privacy.counts.secret,
              })}
            </p>
          ) : null}
          <p className="settings-diagnostics__line" data-testid="diagnostics-checked-at">
            {t('settings.diagnostics.panel.checkedAt')}
            {snapshot.checkedAt}
          </p>
          <details className="settings-diagnostics__modules">
            <summary data-testid="module-summary">
              {t('settings.diagnostics.panel.modulesSummary', {
                count: snapshot.modules.length,
              })}
            </summary>
            <ul className="settings-diagnostics__list" data-testid="module-list">
              {snapshot.modules.map((module, index) => (
                <li
                  key={`${module.id}-${index}`}
                  className="settings-diagnostics__item"
                  data-testid="module-item"
                >
                  {moduleSummary(module, t)}
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : null}

      <p className="settings-card__title">{t('settings.diagnostics.panel.diagnosticsTitle')}</p>
      <button
        type="button"
        className="button button--ghost settings-diagnostics__rebuild"
        data-testid="rebuild-db"
        disabled={rebuilding}
        onClick={() => void rebuild()}
      >
        {rebuilding
          ? t('settings.diagnostics.panel.rebuilding')
          : t('settings.diagnostics.panel.rebuildDb')}
      </button>
      {rebuildError ? (
        <ErrorBanner
          testId="rebuild-error"
          code={rebuildError.code}
          message={rebuildError.message ?? ''}
          detail={rebuildError.detail}
          onHelp={helpFor(rebuildError.code)}
        />
      ) : null}
      {rebuildResult ? (
        <div className="settings-diagnostics__result" data-testid="rebuild-result" role="status">
          <p>
            {t('settings.diagnostics.panel.rebuildResult', {
              notes: rebuildResult.notes,
              versions: rebuildResult.versions,
              skipped: rebuildResult.skipped.length,
            })}
          </p>
          {rebuildResult.skipped.length > 0 ? (
            <ul className="settings-diagnostics__list">
              {rebuildResult.skipped.map((item) => (
                <li key={item.path} data-testid="rebuild-skipped">
                  {t('settings.diagnostics.panel.skippedItem', {
                    path: item.path,
                    reason: item.reason,
                  })}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <button
        type="button"
        className="button button--ghost settings-diagnostics__rebuild"
        data-testid="check-integrity"
        disabled={checkingIntegrity}
        onClick={() => void checkIntegrity()}
      >
        {checkingIntegrity
          ? t('settings.diagnostics.panel.checkingIntegrity')
          : t('settings.diagnostics.panel.checkIntegrity')}
      </button>
      {integrityError ? (
        <ErrorBanner
          testId="integrity-error"
          code={integrityError.code}
          message={integrityError.message ?? ''}
          detail={integrityError.detail}
          onHelp={helpFor(integrityError.code)}
        />
      ) : null}
      {integrity ? <IntegrityReportView report={integrity} /> : null}
      <button
        type="button"
        className="button button--ghost settings-diagnostics__export"
        data-testid="export-diagnostics"
        disabled={exporting}
        onClick={() => void exportBundle()}
      >
        {exporting
          ? t('settings.diagnostics.panel.exporting')
          : t('settings.diagnostics.panel.exportBundle')}
      </button>
      {exportError ? (
        <ErrorBanner
          testId="export-error"
          code={exportError.code}
          message={exportError.message ?? ''}
          detail={exportError.detail}
          onHelp={helpFor(exportError.code)}
        />
      ) : null}
      {exportPath ? (
        <p className="settings-diagnostics__line" data-testid="export-path" role="status">
          {t('settings.diagnostics.panel.exportPath')}
          <code>{exportPath}</code>
        </p>
      ) : null}

      <DiagnosticsBackups diagnostics={diagnostics} onOpenExternal={onOpenExternal} />
      {updater ? <UpdatePanel updater={updater} onOpenExternal={onOpenExternal} /> : null}

      <DiagnosticsTrash
        entries={trashEntries}
        loading={trashLoading}
        restoringId={restoringId}
        message={trashMessage}
        error={trashError}
        helpFor={helpFor}
        onRefresh={() => void refreshTrash()}
        onRestore={(id) => void restoreTrash(id)}
      />
    </section>
  );
}
