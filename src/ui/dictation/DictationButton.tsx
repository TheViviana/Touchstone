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
  const snapshot = useDictationSnapshot();
  useDictationScope(scope);
  if (!snapshot.available) return null;
  const mine = snapshot.scope === scope;
  const status = mine ? snapshot.status : 'idle';

  if (variant === 'menu') {
    return (
      <span className="note-menu__dictation" data-testid={`${testId}-control`}>
        {status === 'recording' ? (
          <>
            <button
              type="button"
              role="menuitem"
              className="note-menu__item note-menu__item--active"
              data-testid={`${testId}-mic`}
              aria-label="停止录音并转写"
              aria-pressed="true"
              title={`正在录音 ${formatDictationElapsed(snapshot.elapsedMs)}，点击停止并转写`}
              onClick={() => stopDictation()}
            >
              <Icon name="stop" size={16} />
              <span>停止并转写</span>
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
              <span>取消录音</span>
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
              <span>{status === 'starting' ? '请求麦克风权限…' : '正在转写…'}</span>
            </span>
            <button
              type="button"
              role="menuitem"
              className="note-menu__item"
              data-testid={`${testId}-cancel`}
              onClick={() => cancelDictation()}
            >
              <Icon name="x" size={16} />
              <span>取消</span>
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              role="menuitem"
              className="note-menu__item"
              data-testid={`${testId}-mic`}
              aria-label="语音输入"
              title="语音输入：点击开始录音，再点停止并转写"
              disabled={disabled}
              onClick={() => void startDictation(scope, { onText })}
            >
              <Icon name="mic" size={16} />
              <span>语音转写</span>
            </button>
            {status === 'error' && snapshot.error ? (
              <span className="note-menu__error" role="alert" data-testid={`${testId}-error`}>
                语音输入失败：{snapshot.error}
              </span>
            ) : null}
          </>
        )}
      </span>
    );
  }

  if (status === 'starting' || status === 'recording' || status === 'transcribing') {
    return (
      <span className="dictation-control" data-testid={`${testId}-control`}>
        {status === 'recording' ? (
          <button
            type="button"
            className="button button--ghost button--icon dictation-control__recording"
            data-testid={`${testId}-mic`}
            aria-label="停止录音并转写"
            aria-pressed="true"
            title={`正在录音 ${formatDictationElapsed(snapshot.elapsedMs)}，点击停止并转写`}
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
            {status === 'starting' ? '请求麦克风权限…' : '正在转写…'}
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
          title={status === 'recording' ? '取消并丢弃这段录音' : '取消'}
          onClick={() => cancelDictation()}
        >
          取消
        </button>
      </span>
    );
  }

  return (
    <span className="dictation-control" data-testid={`${testId}-control`}>
      <button
        type="button"
        className="button button--ghost button--icon"
        data-testid={`${testId}-mic`}
        aria-label="语音输入"
        title="语音输入：点击开始录音，再点停止并转写"
        disabled={disabled}
        onClick={() => void startDictation(scope, { onText })}
      >
        <Icon name="mic" />
      </button>
      {status === 'error' && snapshot.error ? (
        <span
          className="dictation-toast"
          role="alert"
          title={`语音输入失败：${snapshot.error}`}
          data-testid={`${testId}-error`}
        >
          <span className="dictation-toast__track">语音输入失败：{snapshot.error}</span>
        </span>
      ) : null}
    </span>
  );
}
