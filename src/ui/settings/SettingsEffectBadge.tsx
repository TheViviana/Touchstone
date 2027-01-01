import type { MessageKey } from '@kernel';
import { useT } from '../i18n/locale-context';

export type SettingsCardEffect = 'instant' | 'save' | 'autoSave' | 'restart';

const EFFECT_KEYS: Readonly<Record<SettingsCardEffect, MessageKey>> = {
  instant: 'settings.card.badge.instant',
  save: 'settings.card.badge.save',
  autoSave: 'settings.card.badge.autoSave',
  restart: 'settings.card.badge.restart',
};

/** 卡片级生效标记：页面内混合生效方式时，明确该卡片何时生效。 */
export function SettingsEffectBadge({ effect }: { effect: SettingsCardEffect }) {
  const t = useT();
  return (
    <span className={`settings-badge settings-badge--${effect}`}>{t(EFFECT_KEYS[effect])}</span>
  );
}
