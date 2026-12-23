import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

/**
 * 左下角设置入口：设置属于低频全局操作，放在导航卡底部比顶栏更符合使用习惯。
 * 本轮仍是占位浮层，不持有任何配置状态；浮层向右展开，避免被 52px 导航卡裁掉。
 */
export function SettingsButton() {
  const [open, setOpen] = useState(false);
  const scope = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!scope.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="nav-settings" ref={scope}>
      <button
        type="button"
        className="left-nav__item"
        aria-label="设置"
        aria-expanded={open}
        aria-haspopup="dialog"
        title="设置"
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="sliders" size={18} />
      </button>
      {open && (
        <div className="nav-settings__pop" role="dialog" aria-label="设置">
          <p className="nav-settings__title">设置</p>
          <p className="nav-settings__hint">
            设置项将在后续版本开放。当前可用命令面板（⌘K）切换主题、视图与大纲。
          </p>
        </div>
      )}
    </div>
  );
}
