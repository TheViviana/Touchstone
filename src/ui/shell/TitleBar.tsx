import type { PointerEvent } from 'react';

interface TitleBarProps {
  status: string;
  onDragStart?: () => Promise<void>;
}

export function TitleBar({ status, onDragStart }: TitleBarProps) {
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
      <span className="app-status">{status}</span>
    </header>
  );
}
