/**
 * 主要概念：全部手动添加，点开可写解释（可拖拽下边缘改高度），也可以删除。
 * 不再从正文自动提取概念；解释与概念列表按笔记 id 落到工作区，不动 Markdown 原文。
 */
import { useState } from 'react';
import type { ConceptNotesService } from '@services';
import { useConceptNotes } from './useConceptNotes';

export interface ConceptsPanelProps {
  noteId: string;
  /** 组合根注入的概念落盘服务；未注入时用内存态（组件测试）。 */
  concepts?: ConceptNotesService;
}

export function ConceptsPanel({ noteId, concepts }: ConceptsPanelProps) {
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
          aria-label="添加概念"
          placeholder="输入概念后回车添加"
          maxLength={80}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button
          type="submit"
          className="button button--ghost concept-add__button"
          disabled={draft.trim() === '' || terms.includes(draft.trim())}
        >
          添加
        </button>
      </form>
      {terms.length === 0 ? (
        <p className="rail-empty">还没有手动添加的概念。</p>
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
                    aria-label={`概念 ${term}`}
                    onClick={() => setExpanded(open ? null : term)}
                  >
                    <span className="concept__name">{term}</span>
                    {text.trim() && (
                      <span className="concept__dot" title="已有解释" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    className="concept__remove"
                    aria-label={`删除概念 ${term}`}
                    title="删除概念"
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
                    aria-label={`${term} 的解释`}
                    placeholder="写一段自己的解释；拖拽下边缘可调整高度"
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
