import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from '../shell/Icon';

export interface PaletteAction {
  id: string;
  title: string;
  hint?: string;
  /** 条目左侧 24×24 图标块；缺省用命令图标。 */
  icon?: IconName;
  run: () => void;
}

export interface CommandPaletteProps {
  actions: PaletteAction[];
  onClose: () => void;
}

function subsequence(needle: string, haystack: string): boolean {
  let cursor = 0;
  for (const char of haystack) {
    if (char === needle[cursor]) cursor += 1;
    if (cursor === needle.length) return true;
  }
  return needle.length === 0;
}

export function filterActions(actions: PaletteAction[], query: string): PaletteAction[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return actions;
  return actions.filter((action) => {
    const text = `${action.title} ${action.hint ?? ''}`.toLowerCase();
    return text.includes(needle) || subsequence(needle, text);
  });
}

/** 命令面板：输入过滤 + 键盘上下选择 + 回车执行，Esc 关闭。 */
export function CommandPalette({ actions, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const matches = useMemo(() => filterActions(actions, query), [actions, query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setActive(0);
  }, [query]);

  const run = (action: PaletteAction | undefined) => {
    if (!action) return;
    onClose();
    action.run();
  };

  return (
    <div className="palette-scrim" onMouseDown={onClose} role="presentation">
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="命令面板"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <input
          ref={inputRef}
          className="input palette__input"
          aria-label="命令"
          placeholder="输入命令或笔记标题"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              onClose();
              return;
            }
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setActive((value) => (matches.length === 0 ? 0 : (value + 1) % matches.length));
              return;
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActive((value) =>
                matches.length === 0 ? 0 : (value - 1 + matches.length) % matches.length,
              );
              return;
            }
            if (event.key === 'Enter') {
              event.preventDefault();
              run(matches[active]);
            }
          }}
        />
        <ul className="palette__list" role="listbox" aria-label="命令列表">
          {matches.map((action, index) => (
            <li key={action.id} role="option" aria-selected={index === active}>
              <button
                type="button"
                className={`palette__item${index === active ? ' palette__item--active' : ''}`}
                onMouseEnter={() => setActive(index)}
                onClick={() => run(action)}
              >
                <span className="palette__icon" aria-hidden="true">
                  <Icon name={action.icon ?? 'command'} />
                </span>
                <span className="palette__title">{action.title}</span>
                {action.hint && <span className="palette__hint">{action.hint}</span>}
              </button>
            </li>
          ))}
          {matches.length === 0 && <li className="empty-hint">没有匹配的命令。</li>}
        </ul>
      </div>
    </div>
  );
}
