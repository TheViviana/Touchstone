import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { CONFIG } from '../../test/settings-button-helpers';
import { ImportPanel } from './ImportPanel';
import type { ConfigFormState } from './useConfigForm';

function configWith(overrides: Partial<typeof CONFIG> = {}, update = vi.fn()): ConfigFormState {
  return {
    values: { ...CONFIG, ...overrides },
    saving: false,
    loading: false,
    error: '',
    update,
  } as unknown as ConfigFormState;
}

test('图片文档引擎默认 builtin，可切换到 mineru 并展示 MinerU 解析选项', async () => {
  const update = vi.fn();
  renderWithServices(<ImportPanel config={configWith({}, update)} />);

  const select = screen.getByLabelText('图片文档引擎');
  expect(select).toHaveValue('builtin');
  expect(screen.queryByLabelText('MinerU 路径')).not.toBeInTheDocument();

  await userEvent.selectOptions(select, 'mineru');
  expect(update).toHaveBeenCalledWith({ imageEngine: 'mineru' });

  renderWithServices(<ImportPanel config={configWith({ imageEngine: 'mineru' })} />);
  expect(screen.getByLabelText('MinerU 路径')).toBeInTheDocument();
});
