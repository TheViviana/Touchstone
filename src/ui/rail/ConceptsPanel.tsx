/**
 * 主要概念：全部手动添加，点开可写解释（可拖拽下边缘改高度），也可以删除。
 * 不再从正文自动提取概念；解释与概念列表按笔记 id 落到工作区，不动 Markdown 原文。
 */
import { useState } from 'react';
import type { ConceptNotesService } from '@services';
import { useT } from '../i18n/locale-context';
import { useConceptNotes } from './useConceptNotes';

export interface ConceptsPanelProps {
  noteId: string;
  /** 组合根注入的概念落盘服务；未注入时用内存态（组件测试）。 */
  concepts?: ConceptNotesService;
}

export function ConceptsPanel({ noteId, concepts }: ConceptsPanelProps) {
  const t = useT();
  const { terms, notes, add, remove, setNote } = useConceptNotes(noteId, concepts);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  function submit(): void {
    const term = draft.trim();
    if (term === '') return;
    add(term);
    setDraft('');
    setExpanded(term);
  }

  return (
    <div className="concepts">
      <form
        className="concept-add"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <input
          className="input concept-add__input"
          aria-label={t('knowledge.concepts.addAria')}
          placeholder={t('knowledge.concepts.addPlaceholder')}
          maxLength={80}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button
          type="submit"
          className="button button--ghost concept-add__button"
          disabled={draft.trim() === '' || terms.includes(draft.trim())}
        >
          {t('knowledge.action.add')}
        </button>
      </form>
      {terms.length === 0 ? (
        <p className="rail-empty">{t('knowledge.concepts.empty')}</p>
      ) : (
        <ul className="concept-list">
          {terms.map((term) => {
            const open = expanded === term;
            const text = notes[term] ?? '';
            return (
              <li key={term} className="concept" data-open={open}>
                <div className="concept__head">
                  <button
                    type="button"
                    className="concept__term"
                    aria-expanded={open}
                    aria-label={t('knowledge.concepts.termAria', { term })}
                    onClick={() => setExpanded(open ? null : term)}
                  >
                    <span className="concept__name">{term}</span>
                    {text.trim() && (
                      <span
                        className="concept__dot"
                        title={t('knowledge.concepts.hasNote')}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                  <button
                    type="button"
                    className="concept__remove"
                    aria-label={t('knowledge.concepts.removeAria', { term })}
                    title={t('knowledge.concepts.removeTitle')}
                    onClick={() => {
                      if (open) setExpanded(null);
                      remove(term);
                    }}
                  >
                    ×
                  </button>
                </div>
                {open && (
                  <textarea
                    className="concept__note"
                    aria-label={t('knowledge.concepts.noteAria', { term })}
                    placeholder={t('knowledge.concepts.notePlaceholder')}
                    rows={2}
                    value={text}
                    onChange={(event) => setNote(term, event.target.value)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
