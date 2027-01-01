import { useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import type { BannerError, DiagnosticsSnapshotLike } from './diagnostics-utils';
import { formatLocalTime, healthLabel, moduleSummary } from './diagnostics-utils';

export interface DiagnosticsSystemStatusProps {
  snapshot: DiagnosticsSnapshotLike | null;
  loadError: BannerError | null;
  loading: boolean;
  onRefresh: () => void;
  helpFor: (code: string) => (() => void) | undefined;
}

/** 系统状态卡片：只展示体检总览未覆盖的路径、隐私与模块；异常时补充服务与索引明细。 */
export function DiagnosticsSystemStatus({
  snapshot,
  loadError,
  loading,
  onRefresh,
  helpFor,
}: DiagnosticsSystemStatusProps) {
  const t = useT();
  return (
    <section className="settings-card" data-search-anchor="card-health-status">
      <div className="settings-card__head settings-diagnostics__head">
        <div>
          <h3 className="settings-card__title">{t('settings.diagnostics.panel.systemStatus')}</h3>
          <p className="settings-card__desc">{t('settings.diagnostics.panel.systemStatusDesc')}</p>
        </div>
        <button
          type="button"
          className="button button--ghost settings-diagnostics__refresh"
          data-testid="diagnostics-refresh"
          disabled={loading}
          onClick={onRefresh}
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
          {snapshot.services.some((service) => service.status === 'warn') ? (
            <ul className="settings-diagnostics__list" data-testid="service-health-list">
              {snapshot.services
                .filter((service) => service.status === 'warn')
                .map((service) => (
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
          ) : null}
          {snapshot.index.drift !== false ? (
            <p className="settings-diagnostics__line" data-testid="diagnostics-index">
              {t('settings.diagnostics.panel.indexLine', {
                value:
                  snapshot.index.drift === null
                    ? t('settings.diagnostics.panel.driftUnknown')
                    : t('settings.diagnostics.panel.driftYes'),
                detail: snapshot.index.detail,
              })}
            </p>
          ) : null}
          <p className="settings-diagnostics__line" data-testid="diagnostics-checked-at">
            {t('settings.diagnostics.panel.checkedAt')}
            {formatLocalTime(snapshot.checkedAt)}
          </p>
          <div className="settings-diagnostics__group">
            <p className="settings-diagnostics__group-title" data-testid="system-details-summary">
              {t('settings.diagnostics.panel.detailsSummary')}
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
          </div>
          <div className="settings-diagnostics__group">
            <p className="settings-diagnostics__group-title" data-testid="module-summary">
              {t('settings.diagnostics.panel.modulesSummary', {
                count: snapshot.modules.length,
              })}
            </p>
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
          </div>
        </>
      ) : null}
    </section>
  );
}
