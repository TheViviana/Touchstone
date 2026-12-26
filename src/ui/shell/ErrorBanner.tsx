export interface ErrorBannerProps {
  message: string;
  /** 来自结构化错误：仅当明确可重试且提供 onRetry 时才渲染「重试」按钮。 */
  retryable?: boolean;
  onRetry?: () => void;
  className?: string;
}

/** 统一错误横幅：展示错误文案，可重试错误在调用方提供回调时附带「重试」按钮。 */
export function ErrorBanner({ message, retryable, onRetry, className }: ErrorBannerProps) {
  const showRetry = retryable === true && onRetry !== undefined;
  return (
    <div
      className={['error-banner', className].filter(Boolean).join(' ')}
      role="alert"
      data-testid="error-banner"
    >
      <span className="error-banner__message">{message}</span>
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
    </div>
  );
}
