import type { OutlineItem } from '@kernel';

export interface OutlineProps {
  items: OutlineItem[];
  activeId?: string;
  onJump: (id: string) => void;
}

export function Outline({ items, activeId, onJump }: OutlineProps) {
  if (items.length === 0) return null;
  return (
    <nav className="outline" aria-label="文档大纲">
      <p className="column-title">大纲</p>
      <ol>
        {items.map((item) => (
          <li key={item.id} style={{ paddingLeft: `${Math.max(0, item.depth - 1) * 10}px` }}>
            <button
              type="button"
              className={`outline__item${item.id === activeId ? ' outline__item--active' : ''}`}
              onClick={() => onJump(item.id)}
            >
              {item.text}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
