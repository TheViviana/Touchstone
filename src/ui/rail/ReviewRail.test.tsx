import type { StagingService } from '@services';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { ReviewRail } from './ReviewRail';

function stagingStub(overrides: Partial<StagingService> = {}): StagingService {
  const unused = async () => {
    throw new Error('未使用');
  };
  return {
    import: async () => [],
    list: async () => [],
    review: unused,
    confirmBlock: unused,
    restoreBlock: unused,
    acknowledge: unused,
    remeasure: unused,
    retransform: unused,
    enterReview: unused,
    discard: async () => undefined,
    originalText: async () => null,
    ...overrides,
  } as unknown as StagingService;
}

const reading = { title: '笔记', doc: null, backlinks: [], onOpenNote: () => undefined };
const panel = { collapsed: false, toggle: () => undefined };

const staged = {
  note: { id: 's1', title: '导入稿', body: '# 导入稿', tags: [] },
  report: null,
} as unknown as Awaited<ReturnType<StagingService['list']>>[number];

test('待审核数字点开标题列表，Esc 与点外部都能收起', async () => {
  const staging = stagingStub({ list: async () => [staged] });
  render(
    <ReviewRail
      panel={panel}
      activeNoteId={null}
      reading={reading}
      staging={staging}
      onPromoted={() => undefined}
      onImported={() => undefined}
    />,
  );

  const count = await screen.findByRole('button', { name: '待审核 1 篇，查看标题' });
  await userEvent.click(count);
  expect(screen.getByRole('dialog', { name: '待审核标题' })).toHaveTextContent('导入稿');

  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog', { name: '待审核标题' })).not.toBeInTheDocument();

  await userEvent.click(count);
  await userEvent.click(document.body);
  expect(screen.queryByRole('dialog', { name: '待审核标题' })).not.toBeInTheDocument();
});

test('点标题收起浮层并聚焦到该条，结束后仍在待审核列表', async () => {
  const staging = stagingStub({ list: async () => [staged] });
  render(
    <ReviewRail
      panel={panel}
      activeNoteId={null}
      reading={reading}
      staging={staging}
      onPromoted={() => undefined}
      onImported={() => undefined}
    />,
  );

  await userEvent.click(await screen.findByRole('button', { name: '待审核 1 篇，查看标题' }));
  const popover = screen.getByRole('dialog', { name: '待审核标题' });
  await userEvent.click(within(popover).getByRole('button', { name: '导入稿' }));

  expect(screen.queryByRole('dialog', { name: '待审核标题' })).not.toBeInTheDocument();
  expect(screen.getByTestId('import-dropzone')).toBeVisible();
});

test('打开笔记后切到阅读预览；折叠时整卡隐藏', async () => {
  const { rerender } = render(
    <ReviewRail
      panel={panel}
      activeNoteId="n1"
      reading={reading}
      staging={stagingStub()}
      onPromoted={() => undefined}
      onImported={() => undefined}
    />,
  );

  await waitFor(() =>
    expect(screen.getByRole('button', { name: '阅读预览' })).toHaveAttribute(
      'aria-pressed',
      'true',
    ),
  );

  rerender(
    <ReviewRail
      panel={{ collapsed: true, toggle: () => undefined }}
      activeNoteId="n1"
      reading={reading}
      staging={stagingStub()}
      onPromoted={() => undefined}
      onImported={() => undefined}
    />,
  );
  expect(screen.getByLabelText('阅读与审核')).not.toBeVisible();
});

test('未接入导入服务时给出提示，且不渲染待审核计数', () => {
  vi.useFakeTimers();
  render(
    <ReviewRail
      panel={panel}
      activeNoteId={null}
      reading={reading}
      onPromoted={() => undefined}
      onImported={() => undefined}
    />,
  );
  expect(screen.getByText('导入服务未接入，暂不能审核文件。')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /查看标题/ })).not.toBeInTheDocument();
  vi.useRealTimers();
});
