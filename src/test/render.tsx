import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { LocaleProvider } from '../ui/i18n/locale-context';
import { AppServicesProvider } from '../ui/shell/services-context';
import type { AppServices } from '../ui/shell/services-context';
import { createTestServices } from './services';

/**
 * 渲染需要应用服务的组件：返回渲染结果与被注入的实例，便于用例预置数据后断言。
 * `rerender` 也会重新包一层 Provider，避免第二次渲染丢掉服务域。
 */
export function renderWithServices(ui: ReactElement, services: AppServices = createTestServices()) {
  const tree = (child: ReactElement) => (
    <AppServicesProvider services={services}>
      <LocaleProvider store={services.locale}>{child}</LocaleProvider>
    </AppServicesProvider>
  );
  const result = render(tree(ui));
  return {
    ...result,
    services,
    rerender(next: ReactElement) {
      result.rerender(tree(next));
    },
  };
}
