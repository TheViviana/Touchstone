import { Component, type ReactNode } from 'react';

export interface MarkdownErrorBoundaryProps {
  /** 源文本：文本变化时自动重试渲染，避免一次坏片段永久卡在回退态。 */
  source: string;
  children: ReactNode;
}

interface MarkdownErrorBoundaryState {
  failed: boolean;
}

/**
 * 渲染兜底（参考 WorkBuddy 的 MarkdownErrorBoundary）：
 * Markdown 解析/渲染抛错时退回可复制的纯文本，不让一条消息拖垮整个视图。
 */
export class MarkdownErrorBoundary extends Component<
  MarkdownErrorBoundaryProps,
  MarkdownErrorBoundaryState
> {
  override state: MarkdownErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): MarkdownErrorBoundaryState {
    return { failed: true };
  }

  override componentDidCatch(): void {
    // 回退由 state 呈现；这里不再上抛，避免连锁卸载整个页面。
  }

  override componentDidUpdate(previous: MarkdownErrorBoundaryProps): void {
    if (previous.source !== this.props.source && this.state.failed) {
      this.setState({ failed: false });
    }
  }

  override render(): ReactNode {
    if (this.state.failed) {
      return (
        <pre className="md-error-fallback" role="alert" data-testid="markdown-fallback">
          {this.props.source}
        </pre>
      );
    }
    return this.props.children;
  }
}
