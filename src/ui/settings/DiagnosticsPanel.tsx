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
import { ErrorBanner } from '../shell/ErrorBanner';
import { errorHelpHandler } from '../shell/error-help';
import type { BannerError, DiagnosticsSnapshotLike } from './diagnostics-utils';
import { HEALTH_LABEL, moduleSummary, settle, toBannerError } from './diagnostics-utils';
import { DiagnosticsBackups } from './DiagnosticsBackups';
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
    const snapshotTask = settle(diagnostics.snapshot());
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
    else setLoadError(toBannerError(snap.error));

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
      setIntegrityError(toBannerError(integ.error));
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
  }, [diagnostics, updater]);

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
      const failure = toBannerError(error);
      if (failure.code === 'STATE_INVALID') {
        setTrashEntries([]);
      } else {
        setTrashError(failure);
      }
    } finally {
      setTrashLoading(false);
    }
  }, [diagnostics]);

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
      setRebuildError(toBannerError(error));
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
      setIntegrityError(toBannerError(error));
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
      setExportError(toBannerError(error));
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
        `索引已重建并重载${typeof result.chunks === 'number' ? `（${result.chunks} 块）` : ''}`,
      );
      await refresh();
    } catch (error) {
      setIndexError(toBannerError(error));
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
      setTrashMessage(`已恢复到 ${result.path}`);
      await refreshTrash();
    } catch (error) {
      setTrashError(toBannerError(error));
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
    <section className="settings-diagnostics" data-testid="diagnostics" aria-label="系统状态与诊断">
      {healthReady ? (
        <HealthOverview
          report={buildHealthReport({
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
          })}
          onAction={(kind) => void handleHealthAction(kind)}
          disabledActions={disabledHealthActions}
        />
      ) : null}
      {indexError ? (
        <ErrorBanner
          testId="rag-index-error"
          code={indexError.code}
          message="重建索引失败"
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
        <p className="settings-card__title">系统状态</p>
        <button
          type="button"
          className="button button--ghost settings-diagnostics__refresh"
          data-testid="diagnostics-refresh"
          disabled={loading}
          onClick={() => void refresh()}
        >
          {loading ? '检测中…' : '刷新'}
        </button>
      </div>
      {loadError ? (
        <ErrorBanner
          testId="diagnostics-error"
          code={loadError.code}
          message="状态检测失败"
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
                  {service.name}：{HEALTH_LABEL[service.status]} · {service.detail}
                </span>
              </li>
            ))}
          </ul>
          <p className="settings-diagnostics__line" data-testid="diagnostics-index">
            索引漂移：
            {snapshot.index.drift === null ? '未知' : snapshot.index.drift ? '有漂移' : '无漂移'}
            {' · '}
            {snapshot.index.detail}
          </p>
          <p className="settings-diagnostics__line" data-testid="workspace-path">
            工作区：<code>{snapshot.workspacePath}</code>
          </p>
          <p className="settings-diagnostics__line" data-testid="logs-path">
            日志位置：<code>{snapshot.logsPath}</code>
          </p>
          {snapshot.privacy ? (
            <p className="settings-diagnostics__line" data-testid="privacy-stats">
              本地隐私网关：本次会话已遮蔽 {snapshot.privacy.total} 处（邮箱{' '}
              {snapshot.privacy.counts.email} · 手机号 {snapshot.privacy.counts.phone} · IPv4{' '}
              {snapshot.privacy.counts.ipv4} · 密钥 {snapshot.privacy.counts.secret}）
            </p>
          ) : null}
          <p className="settings-diagnostics__line" data-testid="diagnostics-checked-at">
            检测时间：{snapshot.checkedAt}
          </p>
          <details className="settings-diagnostics__modules">
            <summary data-testid="module-summary">模块清单（{snapshot.modules.length}）</summary>
            <ul className="settings-diagnostics__list" data-testid="module-list">
              {snapshot.modules.map((module, index) => (
                <li
                  key={`${module.id}-${index}`}
                  className="settings-diagnostics__item"
                  data-testid="module-item"
                >
                  {moduleSummary(module)}
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : null}

      <p className="settings-card__title">诊断</p>
      <button
        type="button"
        className="button button--ghost settings-diagnostics__rebuild"
        data-testid="rebuild-db"
        disabled={rebuilding}
        onClick={() => void rebuild()}
      >
        {rebuilding ? '重建中…' : '从 Markdown 重建数据库'}
      </button>
      {rebuildError ? (
        <ErrorBanner
          testId="rebuild-error"
          code={rebuildError.code}
          message="重建失败"
          detail={rebuildError.detail}
          onHelp={helpFor(rebuildError.code)}
        />
      ) : null}
      {rebuildResult ? (
        <div className="settings-diagnostics__result" data-testid="rebuild-result" role="status">
          <p>
            已重建 {rebuildResult.notes} 篇笔记、{rebuildResult.versions} 条版本，跳过{' '}
            {rebuildResult.skipped.length} 个文件。
          </p>
          {rebuildResult.skipped.length > 0 ? (
            <ul className="settings-diagnostics__list">
              {rebuildResult.skipped.map((item) => (
                <li key={item.path} data-testid="rebuild-skipped">
                  {item.path}：{item.reason}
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
        {checkingIntegrity ? '检查中…' : '检查完整性'}
      </button>
      {integrityError ? (
        <ErrorBanner
          testId="integrity-error"
          code={integrityError.code}
          message="检查失败"
          detail={integrityError.detail}
          onHelp={helpFor(integrityError.code)}
        />
      ) : null}
      {integrity ? (
        <div className="settings-diagnostics__result" data-testid="integrity-report" role="status">
          <p>
            数据库 {integrity.notesInDb} 篇 · 磁盘 {integrity.filesOnDisk} 篇 · 索引{' '}
            {integrity.chunksInIndex} 篇
          </p>
          {integrity.missingFiles.length === 0 &&
          integrity.unindexedFiles.length === 0 &&
          integrity.staleChunks.length === 0 ? (
            <p data-testid="integrity-clean">未发现不一致。</p>
          ) : null}
          {integrity.missingFiles.length > 0 ? (
            <div>
              <p>数据库有但磁盘缺失（{integrity.missingFiles.length}）：</p>
              <ul className="settings-diagnostics__list" data-testid="integrity-missing">
                {integrity.missingFiles.slice(0, 10).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {integrity.unindexedFiles.length > 0 ? (
            <div>
              <p>磁盘有但数据库缺失（{integrity.unindexedFiles.length}）：</p>
              <ul className="settings-diagnostics__list" data-testid="integrity-unindexed">
                {integrity.unindexedFiles.slice(0, 10).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {integrity.staleChunks.length > 0 ? (
            <div>
              <p>索引中的过期块（{integrity.staleChunks.length}）：</p>
              <ul className="settings-diagnostics__list" data-testid="integrity-stale">
                {integrity.staleChunks.slice(0, 10).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {integrity.truncated ? (
            <p data-testid="integrity-truncated">清单已截断，每类最多显示 10 条。</p>
          ) : null}
        </div>
      ) : null}
      <button
        type="button"
        className="button button--ghost settings-diagnostics__export"
        data-testid="export-diagnostics"
        disabled={exporting}
        onClick={() => void exportBundle()}
      >
        {exporting ? '导出中…' : '导出诊断包'}
      </button>
      {exportError ? (
        <ErrorBanner
          testId="export-error"
          code={exportError.code}
          message="导出失败"
          detail={exportError.detail}
          onHelp={helpFor(exportError.code)}
        />
      ) : null}
      {exportPath ? (
        <p className="settings-diagnostics__line" data-testid="export-path" role="status">
          诊断包：<code>{exportPath}</code>
        </p>
      ) : null}

      <DiagnosticsBackups diagnostics={diagnostics} onOpenExternal={onOpenExternal} />
      {updater ? <UpdatePanel updater={updater} onOpenExternal={onOpenExternal} /> : null}

      <p className="settings-card__title">回收站与上一版本</p>
      <button
        type="button"
        className="button button--ghost settings-diagnostics__rebuild"
        data-testid="trash-refresh"
        disabled={trashLoading}
        onClick={() => void refreshTrash()}
      >
        {trashLoading ? '读取中…' : '刷新回收站'}
      </button>
      {trashError ? (
        <ErrorBanner
          testId="trash-error"
          code={trashError.code}
          message="回收站操作失败"
          detail={trashError.detail}
          onHelp={helpFor(trashError.code)}
        />
      ) : null}
      {trashMessage ? (
        <p className="settings-diagnostics__line" data-testid="trash-message" role="status">
          {trashMessage}
        </p>
      ) : null}
      {trashEntries.length === 0 && !trashLoading ? (
        <p className="settings-diagnostics__line" data-testid="trash-empty">
          回收站暂无备份。
        </p>
      ) : null}
      {trashEntries.length > 0 ? (
        <ul className="settings-diagnostics__list" data-testid="trash-list">
          {trashEntries.slice(0, 10).map((entry) => (
            <li key={entry.id} className="settings-diagnostics__item" data-testid="trash-item">
              <span>
                {entry.originalPath} · {entry.savedAt}
              </span>
              <button
                type="button"
                className="button button--ghost"
                data-testid={`trash-restore-${entry.id}`}
                disabled={restoringId === entry.id}
                onClick={() => void restoreTrash(entry.id)}
              >
                {restoringId === entry.id ? '恢复中…' : '恢复'}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
