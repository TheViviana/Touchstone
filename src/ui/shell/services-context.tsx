import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { AssistantStores, ChatPreferencesStore, ModelRoutingStore } from '@services';

/**
 * 组合根装配的应用服务（ADR 0049）：界面只经上下文取用，不再 import 模块级单例。
 * 三个域都是实例：测试与预览壳可以各建一套，互不覆盖。
 */
export interface AppServices {
  assistant: AssistantStores;
  chatPreferences: ChatPreferencesStore;
  modelRouting: ModelRoutingStore;
}

const ServicesContext = createContext<AppServices | null>(null);

export function AppServicesProvider({
  services,
  children,
}: {
  services: AppServices;
  children: ReactNode;
}) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

/** 缺 Provider 时立刻抛错：装配漏接应当是启动即失败，而不是界面上静默降级。 */
export function useServices(): AppServices {
  const services = useContext(ServicesContext);
  if (!services) {
    throw new Error('缺少 AppServicesProvider：应用服务必须由组合根注入（ADR 0049）');
  }
  return services;
}
