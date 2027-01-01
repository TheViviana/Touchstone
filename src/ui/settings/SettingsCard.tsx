import type { ReactNode } from 'react';
import { SettingsEffectBadge, type SettingsCardEffect } from './SettingsEffectBadge';

export interface SettingsCardProps {
  anchor: string;
  title: string;
  desc: string;
  effect: SettingsCardEffect;
  testId?: string;
  children: ReactNode;
}

/** 常驻展开的设置卡片：标题、说明与生效标记直接展示，内容全部可见、不再折叠。 */
export function SettingsCard({ anchor, title, desc, effect, testId, children }: SettingsCardProps) {
  return (
    <section className="settings-card" data-search-anchor={anchor} data-testid={testId}>
      <div className="settings-card__head">
        <div className="settings-card__title-row">
          <h3 className="settings-card__title">{title}</h3>
          <SettingsEffectBadge effect={effect} />
        </div>
        <p className="settings-card__desc">{desc}</p>
      </div>
      {children}
    </section>
  );
}
