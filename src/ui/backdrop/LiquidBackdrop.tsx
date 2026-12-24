import { useEffect, useRef } from 'react';
import { getBackdropRenderer } from './fluidRenderer';

export interface LiquidBackdropProps {
  /** 液态玻璃材质开启时才挂载背景画布；关闭时零 GPU 开销。 */
  enabled: boolean;
  theme: 'light' | 'dark';
}

/** 液态玻璃动态背景：接管 Crucible 的余烬流体画布，仅在材质开启时渲染。 */
export function LiquidBackdrop({ enabled, theme }: LiquidBackdropProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const host = hostRef.current;
    const renderer = getBackdropRenderer('page');
    if (!host || !renderer) return;
    renderer.setTheme(theme);
    renderer.attach(host);
    return () => renderer.detach();
    // theme 变化由下方独立 effect 更新，避免反复 attach/detach。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    getBackdropRenderer('page')?.setTheme(theme);
  }, [enabled, theme]);

  if (!enabled) return null;
  return (
    <div
      ref={hostRef}
      className="fluid-backdrop-host liquid-backdrop"
      data-testid="liquid-backdrop"
      aria-hidden="true"
    />
  );
}
