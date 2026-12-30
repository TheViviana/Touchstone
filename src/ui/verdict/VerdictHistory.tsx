import { intlLocale } from '@kernel';
import type { Locale } from '@kernel';
import type { VerdictHistoryEntry } from '@services';
import { useLocale, useT } from '../i18n/locale-context';
import { verdictLabel } from '../workspace-meta';

function formatHistoryTime(value: string, locale: Locale): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(intlLocale(locale));
}

export interface VerdictHistoryProps {
  history: readonly VerdictHistoryEntry[];
}

/** 结论记录历史时间线：倒序展示最近 50 次判定/理由/证据/句级标注变化摘要。 */
export function VerdictHistory({ history }: VerdictHistoryProps) {
  const t = useT();
  const locale = useLocale();
  const items = [...history].reverse();
  return (
    <details className="verdict-history" data-testid="verdict-history">
      <summary className="verdict-history__summary-toggle">
        {t('verdict.history.title', { count: history.length })}
      </summary>
      {items.length === 0 ? (
        <p className="settings-hint" data-testid="verdict-history-empty">
          {t('verdict.history.empty')}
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
                  {verdictLabel(item.verdict, locale)}
                </span>
                <time className="verdict-history__time" dateTime={item.at}>
                  {formatHistoryTime(item.at, locale)}
                </time>
              </div>
              <p className="verdict-history__summary">{item.summary}</p>
              {item.reason !== '' ? (
                <p className="verdict-history__reason">
                  {t('verdict.reasonPrefix')}
                  {item.reason}
                </p>
              ) : null}
              {item.evidence.length > 0 || item.annotationCount > 0 ? (
                <p className="verdict-history__meta">
                  {item.evidence.length > 0
                    ? t('verdict.history.evidenceCount', { count: item.evidence.length })
                    : ''}
                  {item.evidence.length > 0 && item.annotationCount > 0 ? ' · ' : ''}
                  {item.annotationCount > 0
                    ? t('verdict.history.annotationCount', { count: item.annotationCount })
                    : ''}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
