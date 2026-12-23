/**
 * 主要概念：点开可写解释（可拖拽下边缘改高度），也可以把噪音概念删掉。
 * 解释与删除都按笔记 id 存在本地，不动 Markdown 原文。
 */
import type { ConceptRef } from '@kernel';
import { useState } from 'react';
import { useConceptNotes } from './useConceptNotes';

export interface ConceptsPanelProps {
  noteId: string;
  concepts: readonly ConceptRef[];
}

const SOURCE_LABEL: Record<ConceptRef['source'], string> = {
  heading: '标题',
  emphasis: '加粗',
  frequency: '高频',
};

export function ConceptsPanel({ noteId, concepts }: ConceptsPanelProps) {
  const { notes, removed, setNote, remove, restore } = useConceptNotes(noteId);
  const [expanded, setExpanded] = useState<string | null>(null);

  if (concepts.length === 0) {
    return <p className="rail-empty">正文里还没有可提取的概念。</p>;
  }

  const visible = concepts.filter((concept) => !removed.includes(concept.term));

  return (
    <div className="concepts">
      {visible.length === 0 ? (
        <p className="rail-empty">概念都被手动删除了。</p>
      ) : (
        <ul className="concept-list">
          {visible.map((concept) => {
            const open = expanded === concept.term;
            const text = notes[concept.term] ?? '';
            return (
              <li key={concept.term} className="concept" data-open={open}>
                <div className="concept__head">
                  <button
                    type="button"
                    className="concept__term"
                    aria-expanded={open}
                    aria-label={`概念 ${concept.term}`}
                    onClick={() => setExpanded(open ? null : concept.term)}
                  >
                    <span className="concept__name">{concept.term}</span>
                    <span className="concept__source">{SOURCE_LABEL[concept.source]}</span>
                    {text.trim() && (
                      <span className="concept__dot" title="已有解释" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    className="concept__remove"
                    aria-label={`删除概念 ${concept.term}`}
                    title="删除概念"
                    onClick={() => {
                      if (open) setExpanded(null);
                      remove(concept.term);
                    }}
                  >
                    ×
                  </button>
                </div>
                {open && (
                  <textarea
                    className="concept__note"
                    aria-label={`${concept.term} 的解释`}
                    placeholder="写一段自己的解释；拖拽下边缘可调整高度"
                    rows={2}
                    value={text}
                    onChange={(event) => setNote(concept.term, event.target.value)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {removed.length > 0 && (
        <button type="button" className="concept__restore" onClick={restore}>
          恢复已删除概念（{removed.length}）
        </button>
      )}
    </div>
  );
}
