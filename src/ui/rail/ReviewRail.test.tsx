import { buildKnowledgeIndex } from '@kernel';
import type { StagingService } from '@services';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import type { ArticleRailProps } from './ArticleRail';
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

const knowledge = buildKnowledgeIndex([
  { id: 'n1', title: '笔记', body: '[[目标笔记]]', tags: ['运维'] },
  { id: 'n2', title: '目标笔记', body: '', tags: [] },
]);

const article: ArticleRailProps = {
  note: { id: 'n1', title: '笔记', body: '# 笔记\n\n第一段正文，提到了目标笔记。', tags: ['运维'] },
  knowledge,
  backTitle: null,
  onOpenNote: () => undefined,
  onOpenTag: () => undefined,
  onBack: () => undefined,
};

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
      article={null}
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
      article={null}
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

test('打开笔记后切到文章关联；折叠时整卡隐藏', async () => {
  const { rerender } = render(
    <ReviewRail
      panel={panel}
      activeNoteId="n1"
      article={article}
      staging={stagingStub()}
      onPromoted={() => undefined}
      onImported={() => undefined}
    />,
  );

  await waitFor(() =>
    expect(screen.getByRole('button', { name: '文章关联' })).toHaveAttribute(
      'aria-pressed',
      'true',
    ),
  );
  expect(screen.getByRole('region', { name: '文章关联' })).toBeVisible();
  expect(screen.getByRole('heading', { name: '笔记' })).toBeInTheDocument();

  rerender(
    <ReviewRail
      panel={{ collapsed: true, toggle: () => undefined }}
      activeNoteId="n1"
      article={article}
      staging={stagingStub()}
      onPromoted={() => undefined}
      onImported={() => undefined}
    />,
  );
  expect(screen.getByLabelText('阅读与审核')).not.toBeVisible();
});

test('文章关联栏展示双链、二度、标签、简介、概念、提及与图谱', async () => {
  render(
    <ReviewRail
      panel={panel}
      activeNoteId="n1"
      article={article}
      staging={stagingStub()}
      onPromoted={() => undefined}
      onImported={() => undefined}
    />,
  );

  await waitFor(() => expect(screen.getByRole('region', { name: '文章关联' })).toBeVisible());
  for (const name of [
    '双链',
    '二度关联',
    '标签',
    '文章简介',
    '主要概念',
    '未链接提及',
    '图谱分析',
  ]) {
    expect(screen.getByRole('region', { name })).toBeInTheDocument();
  }
  expect(screen.getByText('第一段正文，提到了目标笔记。')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '筛选标签 运维' })).toBeInTheDocument();
});

test('切到文章关联或折叠后解除整窗拖放订阅，避免后台静默导入', async () => {
  const off = vi.fn();
  const subscribe = vi.fn(async () => off);
  const { rerender } = render(
    <ReviewRail
      panel={panel}
      activeNoteId={null}
      article={null}
      staging={stagingStub()}
      onPromoted={() => undefined}
      onImported={() => undefined}
      subscribe={subscribe}
    />,
  );
  await waitFor(() => expect(subscribe).toHaveBeenCalledTimes(1));

  rerender(
    <ReviewRail
      panel={panel}
      activeNoteId="n1"
      article={article}
      staging={stagingStub()}
      onPromoted={() => undefined}
      onImported={() => undefined}
      subscribe={subscribe}
    />,
  );
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '文章关联' })).toHaveAttribute(
      'aria-pressed',
      'true',
    ),
  );
  await waitFor(() => expect(off).toHaveBeenCalledTimes(1));
  expect(subscribe).toHaveBeenCalledTimes(1);
});

test('未接入导入服务时给出提示，且不渲染待审核计数', () => {
  vi.useFakeTimers();
  render(
    <ReviewRail
      panel={panel}
      activeNoteId={null}
      article={null}
      onPromoted={() => undefined}
      onImported={() => undefined}
    />,
  );
  expect(screen.getByText('导入服务未接入，暂不能审核文件。')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /查看标题/ })).not.toBeInTheDocument();
  vi.useRealTimers();
});
