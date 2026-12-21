import { getCurrentWebview } from '@tauri-apps/api/webview';
import type { FileDropEvent, FileDropSubscribe } from '@ports';

/** Tauri 拖放载荷的子集：`over` 只带坐标，不改变界面状态。 */
export interface DragDropPayload {
  type: string;
  paths?: string[];
}

/** 传输层：订阅 WebView 的拖放事件，便于测试注入假实现。 */
export interface DragDropTransport {
  subscribe(listener: (payload: DragDropPayload) => void): Promise<() => void>;
}

export function toFileDropEvent(payload: DragDropPayload): FileDropEvent | null {
  const paths = payload.paths ?? [];
  if (payload.type === 'enter') return { kind: 'enter', paths };
  if (payload.type === 'drop') return { kind: 'drop', paths };
  if (payload.type === 'leave') return { kind: 'leave', paths };
  return null;
}

const tauriTransport: DragDropTransport = {
  subscribe: (listener) => getCurrentWebview().onDragDropEvent((event) => listener(event.payload)),
};

/**
 * 把 Tauri 的窗口拖放事件转成端口回调：
 * 空路径的 drop 视为无效拖放（不是文件），不下发。
 */
export function createTauriFileDrop(
  options: { transport?: DragDropTransport } = {},
): FileDropSubscribe {
  const transport = options.transport ?? tauriTransport;

  return async (handlers) =>
    transport.subscribe((payload) => {
      const event = toFileDropEvent(payload);
      if (!event) return;
      if (event.kind === 'enter') {
        handlers.onEnter?.(event.paths);
        return;
      }
      if (event.kind === 'leave') {
        handlers.onLeave?.();
        return;
      }
      if (event.paths.length > 0) handlers.onDrop(event.paths);
    });
}
