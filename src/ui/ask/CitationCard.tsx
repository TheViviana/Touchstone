import type { AskCitation } from '@services';
import { useT } from '../i18n/locale-context';

export interface CitationCardProps {
  citation: AskCitation;
  onOpen: (noteId: string) => void;
}

/** 缺失字段统一显示破折号：桥没给的数字不能拿 0 冒充。 */
const DASH = '—';

export function CitationCard({ citation, onOpen }: CitationCardProps) {
  const t = useT();
  const noteId = citation.historical ? null : citation.noteId;
  const score = typeof citation.rrScore === 'number' ? citation.rrScore.toFixed(2) : DASH;
  const hint = citation.historical
    ? t('chat.citation.historicalNotice')
    : citation.stale
      ? t('chat.citationCard.stale')
      : citation.snippet
        ? t('chat.citationCard.located')
        : t('chat.citationCard.unlocated');

  return (
    <article className="citation-card" data-testid="citation-card">
      <header className="citation-card__head">
        <span className="citation-card__doc">{citation.doc}</span>
        <span className="citation-card__meta">
          {t('chat.citationCard.meta', {
            section: citation.section ?? DASH,
            chunkId: citation.chunkId ?? DASH,
            score,
          })}
        </span>
      </header>
      <p className="citation-card__hint">{hint}</p>
      {citation.text && <blockquote className="citation-card__snippet">{citation.text}</blockquote>}
      {noteId !== null && (
        <button type="button" className="button" onClick={() => onOpen(noteId)}>
          {t('chat.citationCard.openNote')}
        </button>
      )}
    </article>
  );
}
