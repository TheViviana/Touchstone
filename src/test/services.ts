import { createBrowserKeyValueStore } from '../adapters/browser/key-value';
import {
  createAssistantStores,
  createChatPreferences,
  createLocaleStore,
  createModelRouting,
} from '../services';
import type { AppServices } from '../ui/shell/services-context';

/**
 * 组件测试用的服务域：与桌面同构（真实 localStorage 适配器），每个测试可另建一套互不影响。
 * 只给测试用，生产装配点仍然只有 `compose.ts`。
 */
export function createTestServices(): AppServices {
  const backend = createBrowserKeyValueStore();
  return {
    assistant: createAssistantStores(backend),
    chatPreferences: createChatPreferences(backend),
    modelRouting: createModelRouting(backend),
    locale: createLocaleStore(backend),
  };
}
