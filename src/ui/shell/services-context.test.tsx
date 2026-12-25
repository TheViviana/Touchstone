import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { createTestServices } from '../../test/services';
import { AppServicesProvider, useServices } from './services-context';

function Probe() {
  const services = useServices();
  return (
    <span data-testid="profile-name">{services.assistant.profileStore.get().name || '空'}</span>
  );
}

test('Provider 下发的服务实例可被深层组件读取', () => {
  const services = createTestServices();
  services.assistant.profileStore.save({ name: '砚', greeting: '你好' });

  render(
    <AppServicesProvider services={services}>
      <Probe />
    </AppServicesProvider>,
  );

  expect(screen.getByTestId('profile-name')).toHaveTextContent('砚');
});

test('缺少 Provider 时立刻抛错，而不是静默降级', () => {
  expect(() => render(<Probe />)).toThrow('缺少 AppServicesProvider');
});
