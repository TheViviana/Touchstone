import type {
  DbRebuildResult,
  DiagnosticsService,
  DiagnosticsSnapshot,
  HealthState,
  ModuleStatus,
} from '@services';
import { useCallback, useEffect, useState } from 'react';

const HEALTH_LABEL: Record<HealthState, string> = {
  ok: '正常',
  warn: '异常',
  off: '未启用',
};

const MODULE_KIND_LABEL: Record<string, string> = {
  importer: '导入器',
  cleaner: '清洗器',
  translator: '翻译器',
  'rag-provider': 'RAG 提供者',
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function moduleSummary(module: ModuleStatus): string {
  const kind = MODULE_KIND_LABEL[module.kind] ?? module.kind;
  return module.enabled
    ? `${module.name}（${kind}）· 启用`
    : `${module.name}（${kind}）· 禁用：${module.reason ?? '未知原因'}`;
}

export interface DiagnosticsPanelProps {
  diagnostics: DiagnosticsService;
}

/**
 * 设置浮层里的「系统状态 + 诊断」分区（ADR 0035）：
 * 展示三个服务健康、索引漂移、工作区路径、日志位置与模块清单，并可触发从 Markdown 重建数据库。
 */
export function DiagnosticsPanel({ diagnostics }: DiagnosticsPanelProps) {
  const [snapshot, setSnapshot] = useState<DiagnosticsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildResult, setRebuildResult] = useState<DbRebuildResult | null>(null);
  const [rebuildError, setRebuildError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setSnapshot(await diagnostics.snapshot());
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [diagnostics]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function rebuild(): Promise<void> {
    if (rebuilding) return;
    setRebuilding(true);
    setRebuildError('');
    setRebuildResult(null);
    try {
      setRebuildResult(await diagnostics.rebuildDatabase());
    } catch (error) {
      setRebuildError(errorMessage(error));
    } finally {
      setRebuilding(false);
    }
  }

  return (
    <section className="settings-diagnostics" data-testid="diagnostics" aria-label="系统状态与诊断">
      <div className="settings-diagnostics__head">
        <p className="nav-settings__title nav-settings__title--spaced">系统状态</p>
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
        <p className="error-banner" role="alert" data-testid="diagnostics-error">
          状态检测失败：{loadError}
        </p>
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

      <p className="nav-settings__title nav-settings__title--spaced">诊断</p>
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
        <p className="error-banner" role="alert" data-testid="rebuild-error">
          重建失败：{rebuildError}
        </p>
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
    </section>
  );
}
