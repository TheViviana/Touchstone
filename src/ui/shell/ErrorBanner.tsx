import { describeError, isErrorCode, redactHomePath } from '@kernel';

export interface ErrorBannerProps {
  message: string;
  /** 来自结构化错误：仅当明确可重试且提供 onRetry 时才渲染「重试」按钮。 */
  retryable?: boolean;
  onRetry?: () => void;
  /** 结构化错误码：展示「错误码 ｜ 人话」。 */
  code?: string;
  /** 动作文案，默认取 describeError 的建议动作。 */
  actionLabel?: string;
  onAction?: () => void;
  /** 原始详情（第二行折叠展示，展示前脱敏主目录路径）。 */
  detail?: string;
  /** 查看帮助：仅在带错误码且调用方提供外链打开回调时渲染。 */
  onHelp?: () => void;
  className?: string;
  testId?: string;
}

/** 统一错误横幅：错误码人话化，可重试错误带「重试」，可恢复错误带动作按钮与查看帮助。 */
export function ErrorBanner({
  message,
  retryable,
  onRetry,
  code,
  actionLabel,
  onAction,
  detail,
  onHelp,
  className,
  testId,
}: ErrorBannerProps) {
  const guidance = code ? (isErrorCode(code) ? describeError(code) : undefined) : undefined;
  const showRetry = retryable === true && onRetry !== undefined;
  const resolvedAction = actionLabel ?? guidance?.actionLabel;
  const showAction = onAction !== undefined;
  const showHelp = code !== undefined && onHelp !== undefined;
  return (
    <div
      className={['error-banner', className].filter(Boolean).join(' ')}
      role="alert"
      data-testid={testId ?? 'error-banner'}
    >
      <span className="error-banner__message">
        {code && guidance ? (
          <>
            <span data-testid="error-code">{code}</span> ｜ {guidance.message}：
          </>
        ) : code ? (
          <>
            <span data-testid="error-code">{code}</span> ｜{' '}
          </>
        ) : null}
        <span className="error-banner__text">{message}</span>
        {detail ? (
          <details className="error-banner__detail" data-testid="error-detail">
            <summary>详情</summary>
            <span>{redactHomePath(detail)}</span>
          </details>
        ) : null}
      </span>
      {showRetry && (
        <button
          type="button"
          className="button button--ghost"
          data-testid="error-retry"
          onClick={onRetry}
        >
          重试
        </button>
      )}
      {showAction && (
        <button
          type="button"
          className="button button--ghost"
          data-testid="error-action"
          onClick={onAction}
        >
          {resolvedAction ?? '处理'}
        </button>
      )}
      {showHelp && (
        <button
          type="button"
          className="button button--ghost"
          data-testid="error-help"
          onClick={onHelp}
        >
          查看帮助
        </button>
      )}
    </div>
  );
}
