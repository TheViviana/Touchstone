import { errorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { Icon } from '../shell/Icon';
import {
  cancelDictation,
  formatDictationElapsed,
  startDictation,
  stopDictation,
} from './dictation-runtime';
import { useDictationScope, useDictationSnapshot } from './useDictation';

export interface DictationButtonProps {
  scope: string;
  /** 转写成功后回传纯文本；由调用方决定追加到输入框或编辑器光标处。 */
  onText(text: string): void;
  disabled?: boolean;
  /** testid 前缀，默认 `dictation`。 */
  testId?: string;
  /** `icon`（默认）为图标按钮；`menu` 为「⋯」菜单里的整行菜单项（图标 + 文案 + 计时）。 */
  variant?: 'icon' | 'menu';
}

/** 语音输入按钮：录音 → 停止并转写 → 回传文本；失败、取消与转写中状态就地可见。 */
export function DictationButton({
  scope,
  onText,
  disabled = false,
  testId = 'dictation',
  variant = 'icon',
}: DictationButtonProps) {
  const t = useT();
  const locale = useLocale();
  const snapshot = useDictationSnapshot();
  useDictationScope(scope);
  if (!snapshot.available) return null;
  const mine = snapshot.scope === scope;
  const status = mine ? snapshot.status : 'idle';
  const failure =
    status === 'error' && snapshot.error
      ? errorDisplay(new Error(snapshot.error), t, 'runtime.dictation.errorFallback', locale)
      : null;

  if (variant === 'menu') {
    return (
      <div className="note-menu__dictation" data-testid={`${testId}-control`}>
        {status === 'recording' ? (
          <>
            <button
              type="button"
              role="menuitem"
              className="note-menu__item note-menu__item--active"
              data-testid={`${testId}-mic`}
              aria-label={t('runtime.dictation.stopAria')}
              aria-pressed="true"
              title={t('runtime.dictation.recordingTitle', {
                elapsed: formatDictationElapsed(snapshot.elapsedMs),
              })}
              onClick={() => stopDictation()}
            >
              <Icon name="stop" size={16} />
              <span>{t('runtime.dictation.stopAndTranscribe')}</span>
              <span className="note-menu__item-timer" data-testid={`${testId}-timer`}>
                {formatDictationElapsed(snapshot.elapsedMs)}
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="note-menu__item"
              data-testid={`${testId}-cancel`}
              onClick={() => cancelDictation()}
            >
              <Icon name="x" size={16} />
              <span>{t('runtime.dictation.cancelRecording')}</span>
            </button>
          </>
        ) : status === 'starting' || status === 'transcribing' ? (
          <>
            <span
              className="note-menu__item note-menu__item--muted"
              role="status"
              data-testid={`${testId}-status`}
            >
              <Icon name="mic" size={16} />
              <span>
                {status === 'starting'
                  ? t('runtime.dictation.status.requesting')
                  : t('runtime.dictation.status.transcribing')}
              </span>
            </span>
            <button
              type="button"
              role="menuitem"
              className="note-menu__item"
              data-testid={`${testId}-cancel`}
              onClick={() => cancelDictation()}
            >
              <Icon name="x" size={16} />
              <span>{t('runtime.dictation.cancel')}</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              role="menuitem"
              className="note-menu__item"
              data-testid={`${testId}-mic`}
              aria-label={t('runtime.dictation.inputAria')}
              title={t('runtime.dictation.inputTitle')}
              disabled={disabled}
              onClick={() => void startDictation(scope, { onText })}
            >
              <Icon name="mic" size={16} />
              <span>{t('runtime.dictation.transcribe')}</span>
            </button>
            {failure ? (
              <ErrorBanner
                className="note-menu__error"
                testId={`${testId}-error`}
                message={failure.message}
                {...(failure.code ? { code: failure.code } : {})}
                {...(failure.detail ? { detail: failure.detail } : {})}
              />
            ) : null}
          </>
        )}
      </div>
    );
  }

  if (status === 'starting' || status === 'recording' || status === 'transcribing') {
    return (
      <div className="dictation-control" data-testid={`${testId}-control`}>
        {status === 'recording' ? (
          <button
            type="button"
            className="button button--ghost button--icon dictation-control__recording"
            data-testid={`${testId}-mic`}
            aria-label={t('runtime.dictation.stopAria')}
            aria-pressed="true"
            title={t('runtime.dictation.recordingTitle', {
              elapsed: formatDictationElapsed(snapshot.elapsedMs),
            })}
            onClick={() => stopDictation()}
          >
            <Icon name="mic" />
          </button>
        ) : (
          <span
            className="dictation-control__status"
            role="status"
            data-testid={`${testId}-status`}
          >
            {status === 'starting'
              ? t('runtime.dictation.status.requesting')
              : t('runtime.dictation.status.transcribing')}
          </span>
        )}
        {status === 'recording' ? (
          <span className="dictation-control__timer" data-testid={`${testId}-timer`}>
            {formatDictationElapsed(snapshot.elapsedMs)}
          </span>
        ) : null}
        <button
          type="button"
          className="button button--ghost"
          data-testid={`${testId}-cancel`}
          title={
            status === 'recording'
              ? t('runtime.dictation.cancelRecordingTitle')
              : t('runtime.dictation.cancel')
          }
          onClick={() => cancelDictation()}
        >
          {t('runtime.dictation.cancel')}
        </button>
      </div>
    );
  }

  return (
    <div className="dictation-control" data-testid={`${testId}-control`}>
      <button
        type="button"
        className="button button--ghost button--icon"
        data-testid={`${testId}-mic`}
        aria-label={t('runtime.dictation.inputAria')}
        title={t('runtime.dictation.inputTitle')}
        disabled={disabled}
        onClick={() => void startDictation(scope, { onText })}
      >
        <Icon name="mic" />
      </button>
      {failure ? (
        <ErrorBanner
          className="dictation-toast"
          testId={`${testId}-error`}
          message={failure.message}
          {...(failure.code ? { code: failure.code } : {})}
          {...(failure.detail ? { detail: failure.detail } : {})}
        />
      ) : null}
    </div>
  );
}
