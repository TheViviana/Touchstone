import type { VerdictHistoryEntry } from '@services';
import { VERDICT_LABEL } from '../workspace-meta';

function formatHistoryTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export interface VerdictHistoryProps {
  history: readonly VerdictHistoryEntry[];
}

/** 结论记录历史时间线：倒序展示最近 50 次判定/理由/证据/句级标注变化摘要。 */
export function VerdictHistory({ history }: VerdictHistoryProps) {
  const items = [...history].reverse();
  return (
    <details className="verdict-history" data-testid="verdict-history">
      <summary className="verdict-history__summary-toggle">历史时间线（{history.length}）</summary>
      {items.length === 0 ? (
        <p className="settings-hint" data-testid="verdict-history-empty">
          暂无历史记录；保存结论记录或增删句级标注后会在此留下时间线。
        </p>
      ) : (
        <ol className="verdict-history__list">
          {items.map((item, index) => (
            <li
              key={`${item.at}-${index}`}
              className="verdict-history__item"
              data-testid="verdict-history-item"
            >
              <div className="verdict-history__head">
                <span
                  className={`verdict-history__verdict verdict-history__verdict--${item.verdict}`}
                >
                  {VERDICT_LABEL[item.verdict] ?? item.verdict}
                </span>
                <time className="verdict-history__time" dateTime={item.at}>
                  {formatHistoryTime(item.at)}
                </time>
              </div>
              <p className="verdict-history__summary">{item.summary}</p>
              {item.reason !== '' ? (
                <p className="verdict-history__reason">理由：{item.reason}</p>
              ) : null}
              {item.evidence.length > 0 || item.annotationCount > 0 ? (
                <p className="verdict-history__meta">
                  {item.evidence.length > 0 ? `证据 ${item.evidence.length} 条` : ''}
                  {item.evidence.length > 0 && item.annotationCount > 0 ? ' · ' : ''}
                  {item.annotationCount > 0 ? `句级标注 ${item.annotationCount} 处` : ''}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
