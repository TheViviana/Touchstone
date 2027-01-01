import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { useT } from '../i18n/locale-context';

export interface SettingsSaveBarProps {
  /** 未保存更改标记；无更改、无提示且无错误时整条保存栏不占用版面。 */
  dirty?: boolean;
  saving?: boolean;
  /** 保存成功后的提示（如「配置已保存到 config.toml」），短暂展示后自动收起。 */
  message?: string;
  /** 保存失败时的错误横幅（整行展示）。 */
  error?: ReactNode;
  onSave: () => void;
  /** 放弃当前草稿并恢复到上次保存的状态；仅在有未保存更改时显示。 */
  onDiscard?: () => void;
  saveLabel: string;
  testId?: string;
  statusTestId?: string;
  /** 附加操作（如恢复默认）。 */
  extra?: ReactNode;
  /** 无更改时禁用保存按钮（表单型偏好）。 */
  disableWhenClean?: boolean;
}

const SAVED_FLASH_MS = 2800;

/** 设置页底部保存栏：有未保存更改、正在保存、保存提示或错误时才出现。 */
export function SettingsSaveBar({
  dirty = false,
  saving = false,
  message = '',
  error,
  onSave,
  onDiscard,
  saveLabel,
  testId,
  statusTestId,
  extra,
  disableWhenClean = false,
}: SettingsSaveBarProps) {
  const t = useT();
  const [expiredMessage, setExpiredMessage] = useState('');

  useEffect(() => {
    if (!message || dirty) {
      setExpiredMessage('');
      return;
    }
    const timer = window.setTimeout(() => setExpiredMessage(message), SAVED_FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [message, dirty]);

  const messageFresh = message !== '' && expiredMessage !== message;
  const visible = dirty || saving || Boolean(error) || messageFresh;
  if (!visible) return null;

  return (
    <div className="settings-savebar" data-testid="settings-savebar">
      <div className="settings-savebar__state">
        {dirty || messageFresh ? (
          <span
            className={`settings-savebar__status${dirty ? ' is-dirty' : ''}`}
            data-testid={statusTestId ?? 'settings-savebar-status'}
          >
            {dirty ? t('settings.savebar.unsaved') : t('settings.savebar.saved')}
          </span>
        ) : null}
        {messageFresh && !dirty ? (
          <span className="settings-hint settings-savebar__message" role="status" title={message}>
            {message}
          </span>
        ) : null}
      </div>
      {error ? <div className="settings-savebar__error">{error}</div> : null}
      <div className="settings-savebar__actions">
        {extra}
        {dirty && onDiscard ? (
          <button
            type="button"
            className="button button--ghost"
            data-testid="settings-savebar-discard"
            disabled={saving}
            onClick={onDiscard}
          >
            {t('settings.savebar.discard')}
          </button>
        ) : null}
        <button
          type="button"
          className="button button--accent"
          data-testid={testId}
          disabled={saving || (disableWhenClean && !dirty)}
          onClick={onSave}
        >
          {saving ? t('settings.savebar.saving') : saveLabel}
        </button>
      </div>
    </div>
  );
}
