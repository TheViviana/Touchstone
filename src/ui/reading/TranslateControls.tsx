/** 编辑卡工具栏里的翻译入口：开始 / 进度 / 取消 / 关闭译文。 */
import { useT } from '../i18n/locale-context';
import { Icon } from '../shell/Icon';
import type { TranslationState } from './useTranslation';

export interface TranslateControlsProps {
  readonly available: boolean;
  readonly state: TranslationState | null;
  onStart(): void;
  onCancel(): void;
  onDismiss(): void;
}

export function TranslateControls({
  available,
  state,
  onStart,
  onCancel,
  onDismiss,
}: TranslateControlsProps) {
  const t = useT();
  if (!available) return null;
  const streaming = state?.status === 'streaming';
  const progress = streaming ? state?.progress : null;
  const label =
    progress !== null && progress !== undefined && progress.total > 0
      ? t('content.translate.progress', { done: progress.done, total: progress.total })
      : t('content.translate.button');
  const title = state?.error
    ? state.errorDetail
      ? t('content.translate.tooltipWithDetail', {
          message: state.error,
          detail: state.errorDetail,
        })
      : state.error
    : t('content.translate.tooltip');

  return (
    <>
      <button
        type="button"
        className="button button--ghost"
        aria-label={t('content.translate.startAria')}
        title={title}
        disabled={streaming}
        onClick={onStart}
      >
        <Icon name="translate" />
        {label}
      </button>
      {streaming && (
        <button
          type="button"
          className="button button--ghost button--icon"
          aria-label={t('content.translate.cancel')}
          title={t('content.translate.cancel')}
          onClick={onCancel}
        >
          <Icon name="x" />
        </button>
      )}
      {state !== null && !streaming && (
        <button
          type="button"
          className="button button--ghost"
          aria-label={t('content.translate.dismiss')}
          title={t('content.translate.dismiss')}
          onClick={onDismiss}
        >
          <Icon name="eye" />
          {t('content.translate.dismiss')}
        </button>
      )}
    </>
  );
}
