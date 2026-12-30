import type { MessageKey } from '@kernel';
import type { SettingsService } from '@services';
import type { KeyStatus } from './useSecretKey';

/** 翻译「AI 模式」提示：无设置/已配置 Key 时复用当前模型，其余按 Key 状态给出提示。 */
export function aiHint(
  settings: SettingsService | undefined,
  status: KeyStatus,
  t: (key: MessageKey) => string,
): string {
  if (!settings) return t('settings.models.aiHint.reuse');
  if (status === 'configured') return t('settings.models.aiHint.reuse');
  if (status === 'checking') return t('settings.models.aiHint.checking');
  if (status === 'error') return t('settings.models.aiHint.error');
  return t('settings.models.aiHint.missing');
}
