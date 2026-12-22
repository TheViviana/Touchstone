import type { AskCitation } from '@services';

export interface CitationCardProps {
  citation: AskCitation;
  onOpen: (noteId: string) => void;
}

/** 缺失字段统一显示破折号：桥没给的数字不能拿 0 冒充。 */
const DASH = '—';

function hintOf(citation: AskCitation): string {
  if (citation.historical) return '历史文档，无对应笔记';
  if (citation.stale) return '笔记已更新，引用可能已过期';
  return citation.snippet ? '片段已在正文中定位' : '片段未在正文中定位，已展示原始摘录';
}

export function CitationCard({ citation, onOpen }: CitationCardProps) {
  const noteId = citation.historical ? null : citation.noteId;
  const score = typeof citation.rrScore === 'number' ? citation.rrScore.toFixed(2) : DASH;

  return (
    <article className="citation-card" data-testid="citation-card">
      <header className="citation-card__head">
        <span className="citation-card__doc">{citation.doc}</span>
        <span className="citation-card__meta">
          章节 {citation.section ?? DASH} · 块 {citation.chunkId ?? DASH} · 相关度 {score}
        </span>
      </header>
      <p className="citation-card__hint">{hintOf(citation)}</p>
      {citation.text && <blockquote className="citation-card__snippet">{citation.text}</blockquote>}
      {noteId !== null && (
        <button type="button" className="button button--chip" onClick={() => onOpen(noteId)}>
          打开笔记
        </button>
      )}
    </article>
  );
}
