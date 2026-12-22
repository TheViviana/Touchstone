import type { PointerEvent } from 'react';
import type { Theme } from './useTheme';

interface TitleBarProps {
  status: string;
  onDragStart?: () => Promise<void>;
  theme?: Theme;
  onToggleTheme?: () => void;
}

export function TitleBar({ status, onDragStart, theme, onToggleTheme }: TitleBarProps) {
  const handlePointerDown = async (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !onDragStart) return;
    await onDragStart();
  };

  return (
    <header className="app-titlebar" data-testid="titlebar">
      <div
        className="app-titlebar-drag"
        data-testid="titlebar-drag"
        data-drag-region="true"
        onPointerDown={handlePointerDown}
      >
        <span className="app-brand">金石 Touchstone</span>
      </div>
      <div className="app-titlebar-actions">
        {onToggleTheme && (
          <button
            type="button"
            className="button button--chip"
            aria-label="切换主题"
            title={theme === 'light' ? '切换到深色' : '切换到浅色'}
            onClick={onToggleTheme}
          >
            {theme === 'light' ? '深色' : '浅色'}
          </button>
        )}
        <span className="app-status">{status}</span>
      </div>
    </header>
  );
}
