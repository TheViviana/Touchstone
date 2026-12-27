import type { AppConfigStore, AppConfigValues } from '@ports';
import { DEFAULT_CONFIG } from '../tauri/config';

/**
 * 浏览器预览/E2E 用的内存配置存储（T4 · E2）：
 * 只在显式开启 memorySettings 时注入，默认预览仍不注入设置服务；语义与 Tauri 适配器（load/save）一致。
 */
export function createMemoryConfigStore(
  initial: Partial<AppConfigValues> = {},
): AppConfigStore & { current(): AppConfigValues } {
  let values: AppConfigValues = { ...DEFAULT_CONFIG, ...initial };
  return {
    async load() {
      return { ...values };
    },
    async save(next) {
      values = { ...next };
      return { ...values };
    },
    current() {
      return { ...values };
    },
  };
}
