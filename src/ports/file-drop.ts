/**
 * 原生窗口拖放端口。
 *
 * Tauri 的窗口级拖放由运行时接管（wry 拦截 OS 投递并吞掉 drop），
 * WebView 里的 HTML5 `drop` 事件收不到文件，因此只能通过事件订阅拿磁盘路径。
 * 浏览器预览与测试不订阅，继续走 HTML5 事件。
 */
export interface FileDropEvent {
  kind: 'enter' | 'leave' | 'drop';
  paths: string[];
}

export interface FileDropHandlers {
  onEnter?(paths: string[]): void;
  onLeave?(): void;
  onDrop(paths: string[]): void;
}

/** 订阅原生拖放，返回取消订阅函数。 */
export type FileDropSubscribe = (handlers: FileDropHandlers) => Promise<() => void>;
