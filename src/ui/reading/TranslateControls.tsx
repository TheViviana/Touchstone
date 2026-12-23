/** 编辑卡工具栏里的翻译入口：开始 / 进度 / 取消 / 关闭译文。 */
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
  if (!available) return null;
  const streaming = state?.status === 'streaming';
  const progress = streaming ? state?.progress : null;
  const label =
    progress !== null && progress !== undefined && progress.total > 0
      ? `翻译 ${progress.done}/${progress.total}`
      : '翻译';

  return (
    <>
      <button
        type="button"
        className="button button--ghost"
        aria-label="翻译正文"
        title={state?.error ?? '逐段对照翻译当前正文'}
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
          aria-label="取消翻译"
          title="取消翻译"
          onClick={onCancel}
        >
          <Icon name="x" />
        </button>
      )}
      {state !== null && !streaming && (
        <button
          type="button"
          className="button button--ghost"
          aria-label="关闭译文"
          title="关闭译文"
          onClick={onDismiss}
        >
          <Icon name="eye" />
          关闭译文
        </button>
      )}
    </>
  );
}
