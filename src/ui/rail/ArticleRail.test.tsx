import { buildKnowledgeIndex } from '@kernel';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import type { ArticleRailProps } from './ArticleRail';
import { ArticleRail } from './ArticleRail';

const knowledge = buildKnowledgeIndex([
  {
    id: 'n1',
    title: '中心笔记',
    body: '[[直接笔记#步骤]]\n\n部署手册里写过步骤。',
    tags: ['运维'],
  },
  { id: 'n2', title: '直接笔记', body: '[[二度笔记]]', tags: [] },
  { id: 'n3', title: '二度笔记', body: '', tags: [] },
  { id: 'n4', title: '部署手册', body: '', tags: [] },
  { id: 'n5', title: '反向笔记', body: '[[中心笔记]]', tags: [] },
]);

function props(overrides: Partial<ArticleRailProps> = {}): ArticleRailProps {
  return {
    note: {
      id: 'n1',
      title: '中心笔记',
      body: '# 中心笔记\n\n**备份**每周一次，详见部署手册。',
      tags: ['运维'],
    },
    knowledge,
    backTitle: null,
    onOpenNote: () => undefined,
    onOpenTag: () => undefined,
    onBack: () => undefined,
    ...overrides,
  };
}

test('七段信息齐全，双链与未链接提及都可点击跳转', async () => {
  const onOpenNote = vi.fn();
  render(<ArticleRail {...props({ onOpenNote })} />);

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
  expect(screen.getByText('备份每周一次，详见部署手册。')).toBeInTheDocument();
  expect(screen.getByText('指向 · 1')).toBeInTheDocument();
  expect(screen.getByText('来自 · 1')).toBeInTheDocument();
  expect(screen.getByText('#步骤')).toBeInTheDocument();

  const links = within(screen.getByRole('region', { name: '双链' }));
  await userEvent.click(links.getByRole('button', { name: /直接笔记/ }));
  expect(onOpenNote).toHaveBeenCalledWith('n2');

  await userEvent.click(links.getByRole('button', { name: /反向笔记/ }));
  expect(onOpenNote).toHaveBeenCalledWith('n5');

  await userEvent.click(screen.getByRole('button', { name: /部署手册/ }));
  expect(onOpenNote).toHaveBeenCalledWith('n4');
});

test('标签可筛选，概念可展开写解释', async () => {
  window.localStorage.clear();
  const onOpenTag = vi.fn();
  render(<ArticleRail {...props({ onOpenTag })} />);

  await userEvent.click(screen.getByRole('button', { name: '筛选标签 运维' }));
  expect(onOpenTag).toHaveBeenCalledWith('运维');

  await userEvent.type(screen.getByLabelText('添加概念'), '备份');
  await userEvent.click(screen.getByRole('button', { name: '添加' }));
  expect(screen.getByRole('textbox', { name: '备份 的解释' })).toBeInTheDocument();
});

test('标签末尾可点圆圈加号手动添加标签，支持回车与取消', async () => {
  const onTagAdd = vi.fn();
  render(<ArticleRail {...props({ onTagAdd })} />);

  await userEvent.click(screen.getByRole('button', { name: '添加标签' }));
  const input = screen.getByRole('textbox', { name: '新标签' });
  await userEvent.type(input, '#机器学习');
  await userEvent.keyboard('{Enter}');
  expect(onTagAdd).toHaveBeenCalledWith('机器学习');
  expect(screen.queryByRole('textbox', { name: '新标签' })).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: '添加标签' }));
  await userEvent.type(screen.getByRole('textbox', { name: '新标签' }), '临时');
  await userEvent.click(screen.getByRole('button', { name: '取消' }));
  expect(screen.queryByRole('textbox', { name: '新标签' })).not.toBeInTheDocument();
  expect(onTagAdd).toHaveBeenCalledTimes(1);
});

test('图谱节点可点开对应笔记，中心节点不可点', async () => {
  const onOpenNote = vi.fn();
  render(<ArticleRail {...props({ onOpenNote })} />);

  expect(screen.getByRole('img', { name: '当前笔记：中心笔记' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '打开笔记：二度笔记' }));
  expect(onOpenNote).toHaveBeenCalledWith('n3');
  expect(screen.getByText('直接关联 2 · 二度关联 1')).toBeInTheDocument();
});

test('空笔记的每段都有空态文案', () => {
  const empty = buildKnowledgeIndex([{ id: 'e1', title: '', body: '', tags: [] }]);
  render(
    <ArticleRail
      note={{ id: 'e1', title: '', body: '', tags: [] }}
      knowledge={empty}
      backTitle={null}
      onOpenNote={() => undefined}
      onOpenTag={() => undefined}
      onBack={() => undefined}
    />,
  );

  expect(screen.getByText('正文里还没有 [[双链]]。')).toBeInTheDocument();
  expect(screen.getByText('还没有其他笔记链接到本篇。')).toBeInTheDocument();
  expect(screen.getByText('还没有二度关联笔记。')).toBeInTheDocument();
  expect(screen.getByText('本篇还没有标签。')).toBeInTheDocument();
  expect(screen.getByText('正文还没有可摘要的段落。')).toBeInTheDocument();
  expect(screen.getByText('还没有手动添加的概念。')).toBeInTheDocument();
  expect(screen.getByText('没有发现未链接的提及。')).toBeInTheDocument();
  expect(screen.getByText(/还没有关联笔记/)).toBeInTheDocument();
});

test('有返回栈时出现返回按钮，点击回到上一篇', async () => {
  const onBack = vi.fn();
  const { rerender } = render(<ArticleRail {...props()} />);
  expect(screen.queryByRole('button', { name: '返回上一篇' })).toBeNull();

  rerender(<ArticleRail {...props({ backTitle: '上一篇目', onBack })} />);
  await userEvent.click(screen.getByRole('button', { name: '返回上一篇' }));
  expect(onBack).toHaveBeenCalled();
});

test('文章简介可编辑保存，手写简介可一键恢复自动摘要', async () => {
  const onSummaryChange = vi.fn();
  const { rerender } = render(<ArticleRail {...props({ onSummaryChange })} />);

  await userEvent.click(screen.getByRole('button', { name: '编辑文章简介' }));
  const editor = screen.getByRole('textbox', { name: '编辑文章简介' });
  expect(editor).toHaveValue('备份每周一次，详见部署手册。');
  await userEvent.clear(editor);
  await userEvent.type(editor, '  团队备份规范摘要  ');
  await userEvent.click(screen.getByRole('button', { name: '保存' }));

  expect(onSummaryChange).toHaveBeenCalledWith('团队备份规范摘要');
  expect(screen.queryByRole('textbox', { name: '编辑文章简介' })).not.toBeInTheDocument();

  rerender(
    <ArticleRail
      {...props({
        onSummaryChange,
        note: {
          id: 'n1',
          title: '中心笔记',
          body: '# 中心笔记\n\n**备份**每周一次，详见部署手册。',
          tags: ['运维'],
          summary: '团队备份规范摘要',
        },
      })}
    />,
  );
  expect(screen.getByText('团队备份规范摘要')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '恢复自动摘要' }));
  expect(onSummaryChange).toHaveBeenLastCalledWith(undefined);
});

test('简介编辑可取消，清空保存等于恢复自动摘要', async () => {
  const onSummaryChange = vi.fn();
  render(<ArticleRail {...props({ onSummaryChange })} />);

  await userEvent.click(screen.getByRole('button', { name: '编辑文章简介' }));
  await userEvent.type(screen.getByRole('textbox', { name: '编辑文章简介' }), '临时');
  await userEvent.click(screen.getByRole('button', { name: '取消' }));
  expect(onSummaryChange).not.toHaveBeenCalled();

  await userEvent.click(screen.getByRole('button', { name: '编辑文章简介' }));
  await userEvent.clear(screen.getByRole('textbox', { name: '编辑文章简介' }));
  await userEvent.click(screen.getByRole('button', { name: '保存' }));
  expect(onSummaryChange).toHaveBeenCalledWith(undefined);
});
