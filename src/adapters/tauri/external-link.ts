import { toTouchstoneError } from '@kernel';
import type { InvokeFn } from './fs';

/**
 * 外链打开适配器：只允许 http/https/mailto，URL 交给 Rust 校验后调用系统默认浏览器。
 * WebView 内不放行任意导航，避免把外部站点带进应用上下文。
 */
export function createTauriExternalOpener(invoke: InvokeFn): (url: string) => Promise<void> {
  return async (url: string) => {
    try {
      await invoke('open_external_url', { url });
    } catch (error) {
      throw toTouchstoneError(error, 'STATE_INVALID');
    }
  };
}
