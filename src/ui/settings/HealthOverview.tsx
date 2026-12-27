import type { HealthActionKind, HealthReport, HealthStatus } from '@kernel';

const STATUS_LABEL: Record<HealthStatus, string> = {
  ok: '正常',
  warn: '注意',
  fail: '异常',
};

const OVERALL_LABEL: Record<HealthStatus, string> = {
  ok: '整体正常',
  warn: '需要留意',
  fail: '需要处理',
};

export interface HealthOverviewProps {
  report: HealthReport;
  onAction: (kind: HealthActionKind) => void;
  /** 当前环境无法执行的动作品类：不渲染对应按钮（不显示死按钮）。 */
  disabledActions?: readonly HealthActionKind[];
}

/** 诊断与维护页顶部体检总览（T4 · E1）：只读汇总三态 + 一句人话 + 至多一个真实动作。 */
export function HealthOverview({ report, onAction, disabledActions = [] }: HealthOverviewProps) {
  return (
    <section className="health-overview" data-testid="health-overview" aria-label="体检总览">
      <div className="health-overview__head">
        <p className="settings-card__title">体检总览</p>
        <span
          className={`health-overview__overall health-overview__overall--${report.overall}`}
          data-testid="health-overall"
        >
          {OVERALL_LABEL[report.overall]}
        </span>
      </div>
      <ul className="health-overview__list">
        {report.items.map((item) => {
          const action = item.action;
          const showAction = action !== undefined && !disabledActions.includes(action.kind);
          return (
            <li
              key={item.id}
              className="health-overview__item"
              data-testid={`health-item-${item.id}`}
              data-status={item.status}
            >
              <span
                className={`settings-diagnostics__dot settings-diagnostics__dot--${item.status === 'fail' ? 'warn' : item.status} health-overview__dot--${item.status}`}
                aria-hidden="true"
              />
              <span className="health-overview__text">
                <span className="health-overview__label">{item.label}</span>
                <span className="health-overview__status">{STATUS_LABEL[item.status]}</span>
                <span className="health-overview__summary">{item.summary}</span>
              </span>
              {showAction && action ? (
                <button
                  type="button"
                  className="button button--ghost health-overview__action"
                  data-testid={`health-action-${item.id}`}
                  onClick={() => onAction(action.kind)}
                >
                  {action.label}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
