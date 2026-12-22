import type { Backlink } from '@kernel';

export interface BacklinksProps {
  items: Backlink[];
  onOpen: (noteId: string) => void;
}

export function Backlinks({ items, onOpen }: BacklinksProps) {
  return (
    <section className="backlinks" aria-label="反向链接">
      <p className="column-title">反向链接 · {items.length}</p>
      {items.length === 0 ? (
        <p className="empty-hint">还没有其他笔记链接到本篇。</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={`${item.sourceId}-${item.line}`}>
              <button type="button" className="backlink" onClick={() => onOpen(item.sourceId)}>
                <span className="backlink__title">{item.sourceTitle || '未命名笔记'}</span>
                <span className="backlink__snippet">{item.snippet}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
