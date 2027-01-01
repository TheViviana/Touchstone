import { useEffect, useRef } from 'react';
import { useT } from '../i18n/locale-context';

export interface SettingsLeaveConfirmProps {
  onCancel: () => void;
  onDiscard: () => void;
}

/** 关闭设置窗口前的未保存草稿确认；默认聚焦「继续编辑」，避免误丢弃。 */
export function SettingsLeaveConfirm({ onCancel, onDiscard }: SettingsLeaveConfirmProps) {
  const t = useT();
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const previousRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    previousRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelRef.current?.focus();
    return () => {
      const previous = previousRef.current;
      if (previous?.isConnected && !previous.closest('[role="alertdialog"]')) previous.focus();
    };
  }, []);

  return (
    <div className="settings-confirm" data-testid="settings-leave-confirm">
      <div className="settings-confirm__backdrop" aria-hidden="true" />
      <div
        className="settings-confirm__card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="settings-confirm-title"
        aria-describedby="settings-confirm-desc"
      >
        <h3 className="settings-confirm__title" id="settings-confirm-title">
          {t('settings.dialog.leave.title')}
        </h3>
        <p className="settings-confirm__desc" id="settings-confirm-desc">
          {t('settings.dialog.leave.desc')}
        </p>
        <div className="settings-confirm__actions">
          <button
            ref={cancelRef}
            type="button"
            className="button button--accent"
            data-testid="settings-confirm-stay"
            onClick={onCancel}
          >
            {t('settings.dialog.leave.stay')}
          </button>
          <button
            type="button"
            className="button button--ghost"
            data-testid="settings-confirm-discard"
            onClick={onDiscard}
          >
            {t('settings.dialog.leave.discard')}
          </button>
        </div>
      </div>
    </div>
  );
}
