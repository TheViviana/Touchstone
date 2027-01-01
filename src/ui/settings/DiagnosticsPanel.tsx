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
import { settle, toBannerError } from './diagnostics-utils';
import { DataMaintenance } from './DataMaintenance';
import { DiagnosticsBackups } from './DiagnosticsBackups';
import { DiagnosticsTrash, IntegrityReportView } from './DiagnosticsResults';
import { DiagnosticsSystemStatus } from './DiagnosticsSystemStatus';
import { HealthOverview } from './HealthOverview';
import { SettingsTabs } from './SettingsTabs';
import { UpdatePanel } from './UpdatePanel';

export interface DiagnosticsPanelProps {
  diagnostics: DiagnosticsService;
  /** 应用更新服务（ADR 0075）；未注入（浏览器预览/组件测试）时不渲染更新区。 */
  updater?: UpdaterService;
  /** 外链打开（查看帮助）；未注入时不渲染「查看帮助」按钮。 */
  onOpenExternal?: (url: string) => void;
  /** 检索引擎维护（体检总览的「重建索引」动作）；未注入时不渲染该动作按钮。 */
  ragAdmin?: RagAdminService;
  /** 清空全部对话会话与分组（数据与备份页签）。 */
  onClearChats?: () => void;
  /** 搜索跳转：目标页签与触发序号。 */
  jumpTab?: string;
  jumpNonce?: number;
}

type DiagnosticsTab = 'health' | 'data';

/**
 * 设置窗口里的「诊断与维护」页（ADR 0035；T4 · E1 顶部体检总览）：
 * 展示三个服务健康、索引漂移、工作区路径、日志位置与模块清单，并可触发从 Markdown 重建数据库。
 */
export function DiagnosticsPanel({
  diagnostics,
  updater,
  onOpenExternal,
  ragAdmin,
  onClearChats,
  jumpTab,
  jumpNonce,
}: DiagnosticsPanelProps) {
  const t = useT();
  const locale = useLocale();
  const [tab, setTab] = useState<DiagnosticsTab>('health');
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
  const [clearingTrash, setClearingTrash] = useState(false);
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

  useEffect(() => {
    if (jumpNonce && (jumpTab === 'health' || jumpTab === 'data')) setTab(jumpTab);
  }, [jumpNonce, jumpTab]);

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
      setTab('data');
      window.setTimeout(() => {
        document
          .querySelector('[data-testid="db-backups-title"]')
          ?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
      }, 0);
    } else {
      document
        .querySelector('[data-testid="update-panel"]')
        ?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    }
  }

  async function restoreTrash(id: string): Promise<void> {
    if (restoringId !== '' || clearingTrash || !diagnostics.restoreTrash) return;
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

  async function clearTrash(): Promise<void> {
    if (clearingTrash || restoringId !== '' || !diagnostics.clearTrash) return;
    setClearingTrash(true);
    setTrashError(null);
    setTrashMessage('');
    try {
      const cleared = await diagnostics.clearTrash();
      setTrashMessage(t('settings.diagnostics.trash.cleared', { count: cleared }));
      await refreshTrash();
    } catch (error) {
      setTrashError(toBannerError(error, t, 'settings.diagnostics.trash.actionFailed', locale));
    } finally {
      setClearingTrash(false);
    }
  }

  const helpFor = (code: string) => errorHelpHandler(code, onOpenExternal);
  const disabledHealthActions: HealthActionKind[] = [
    ...(ragAdmin ? [] : (['rebuild-index'] as HealthActionKind[])),
    ...(diagnostics.supportsIntegrity === false ? (['check-integrity'] as HealthActionKind[]) : []),
  ];

  return (
    <section
      className="settings-panel settings-diagnostics"
      data-testid="diagnostics"
      aria-label={t('settings.diagnostics.panel.aria')}
    >
      <SettingsTabs<DiagnosticsTab>
        tabs={[
          { id: 'health', label: t('settings.diagnostics.tab.health') },
          { id: 'data', label: t('settings.diagnostics.tab.data') },
        ]}
        active={tab}
        onChange={setTab}
        ariaLabel={t('settings.diagnostics.tabsAria')}
        testIdPrefix="diagnostics-tab"
      />
      {tab === 'health' ? (
        <>
          <div className="settings-diagnostics__split">
            <div className="settings-diagnostics__column">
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
                <p
                  className="settings-diagnostics__line"
                  data-testid="rag-index-message"
                  role="status"
                >
                  {indexMessage}
                </p>
              ) : null}
              <section className="settings-card" data-search-anchor="card-health-actions">
                <div className="settings-card__head">
                  <h3 className="settings-card__title">
                    {t('settings.diagnostics.panel.diagnosticsTitle')}
                  </h3>
                  <p className="settings-card__desc">
                    {t('settings.diagnostics.panel.actionsDesc')}
                  </p>
                </div>
                <ul className="settings-diagnostics__actions">
                  <li className="settings-diagnostics__action">
                    <div className="settings-diagnostics__action-text">
                      <span className="settings-diagnostics__action-title">
                        {t('settings.diagnostics.panel.rebuildDb')}
                      </span>
                      <span className="settings-hint">
                        {t('settings.diagnostics.panel.rebuildDbDesc')}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="button button--ghost settings-diagnostics__rebuild"
                      data-testid="rebuild-db"
                      disabled={rebuilding}
                      onClick={() => void rebuild()}
                    >
                      {rebuilding
                        ? t('settings.diagnostics.panel.rebuilding')
                        : t('settings.diagnostics.panel.startRebuild')}
                    </button>
                  </li>
                  <li className="settings-diagnostics__action">
                    <div className="settings-diagnostics__action-text">
                      <span className="settings-diagnostics__action-title">
                        {t('settings.diagnostics.panel.checkIntegrity')}
                      </span>
                      <span className="settings-hint">
                        {t('settings.diagnostics.panel.checkIntegrityDesc')}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="button button--ghost settings-diagnostics__rebuild"
                      data-testid="check-integrity"
                      disabled={checkingIntegrity}
                      onClick={() => void checkIntegrity()}
                    >
                      {checkingIntegrity
                        ? t('settings.diagnostics.panel.checkingIntegrity')
                        : t('settings.diagnostics.panel.startCheck')}
                    </button>
                  </li>
                  <li className="settings-diagnostics__action">
                    <div className="settings-diagnostics__action-text">
                      <span className="settings-diagnostics__action-title">
                        {t('settings.diagnostics.panel.exportBundle')}
                      </span>
                      <span className="settings-hint">
                        {t('settings.diagnostics.panel.exportBundleDesc')}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="button button--ghost settings-diagnostics__export"
                      data-testid="export-diagnostics"
                      disabled={exporting}
                      onClick={() => void exportBundle()}
                    >
                      {exporting
                        ? t('settings.diagnostics.panel.exporting')
                        : t('settings.diagnostics.panel.exportAction')}
                    </button>
                  </li>
                </ul>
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
                  <div
                    className="settings-diagnostics__result"
                    data-testid="rebuild-result"
                    role="status"
                  >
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
              </section>
            </div>
            <div className="settings-diagnostics__column">
              <DiagnosticsSystemStatus
                snapshot={snapshot}
                loadError={loadError}
                loading={loading}
                onRefresh={() => void refresh()}
                helpFor={helpFor}
              />
            </div>
          </div>

          {updater ? <UpdatePanel updater={updater} onOpenExternal={onOpenExternal} /> : null}
        </>
      ) : (
        <>
          <DiagnosticsBackups diagnostics={diagnostics} onOpenExternal={onOpenExternal} />
          <DiagnosticsTrash
            entries={trashEntries}
            loading={trashLoading}
            restoringId={restoringId}
            clearing={clearingTrash}
            canClear={Boolean(diagnostics.clearTrash)}
            message={trashMessage}
            error={trashError}
            helpFor={helpFor}
            onRefresh={() => void refreshTrash()}
            onRestore={(id) => void restoreTrash(id)}
            onClear={() => void clearTrash()}
          />
          <DataMaintenance onClearChats={onClearChats} />
        </>
      )}
    </section>
  );
}
