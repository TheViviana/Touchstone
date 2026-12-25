import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { AppServicesProvider } from '../ui/shell/services-context';
import type { AppServices } from '../ui/shell/services-context';
import { createTestServices } from './services';

/**
 * 渲染需要应用服务的组件：返回渲染结果与被注入的实例，便于用例预置数据后断言。
 * `rerender` 也会重新包一层 Provider，避免第二次渲染丢掉服务域。
 */
export function renderWithServices(ui: ReactElement, services: AppServices = createTestServices()) {
  const result = render(<AppServicesProvider services={services}>{ui}</AppServicesProvider>);
  return {
    ...result,
    services,
    rerender(next: ReactElement) {
      result.rerender(<AppServicesProvider services={services}>{next}</AppServicesProvider>);
    },
  };
}
