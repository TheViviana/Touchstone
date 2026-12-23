import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { parseMarkdownDocument } from '@kernel';
import { ReadingPane } from './ReadingPane';

beforeEach(() => {
  window.localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const doc = parseMarkdownDocument('# 总览\n\n正文\n\n## 备份\n\n内容\n\n返回 [[来源]]');

test('渲染标题、统计、大纲与正文', () => {
  render(<ReadingPane title="运维手册" doc={doc} backlinks={[]} onOpenNote={() => {}} />);
  expect(screen.getByRole('heading', { name: '运维手册' })).toBeInTheDocument();
  expect(screen.getByText(/字/)).toBeInTheDocument();
  expect(screen.getByRole('navigation', { name: '文档大纲' })).toHaveTextContent('备份');
  expect(screen.getByRole('heading', { name: '总览' })).toBeInTheDocument();
});

test('点击大纲跳转到对应标题', async () => {
  render(<ReadingPane title="运维手册" doc={doc} backlinks={[]} onOpenNote={() => {}} />);
  await userEvent.click(screen.getByRole('button', { name: '备份' }));
  expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
});

test('反向链接可回到来源笔记', async () => {
  const onOpenNote = vi.fn();
  render(
    <ReadingPane
      title="运维手册"
      doc={doc}
      backlinks={[
        {
          sourceId: 'n9',
          sourceTitle: '故障复盘',
          target: '运维手册',
          heading: null,
          line: 3,
          snippet: '见 [[运维手册]]',
        },
      ]}
      onOpenNote={onOpenNote}
    />,
  );
  await userEvent.click(screen.getByRole('button', { name: /故障复盘/ }));
  expect(onOpenNote).toHaveBeenCalledWith('n9');
});

test('字号调整写入阅读区变量并持久化', async () => {
  const { container } = render(
    <ReadingPane title="运维手册" doc={doc} backlinks={[]} onOpenNote={() => {}} />,
  );
  const body = container.querySelector('.reading-body') as HTMLElement;
  expect(body.style.getPropertyValue('--reading-size')).toBe('15px');
  await userEvent.click(screen.getByRole('button', { name: '增大字号' }));
  expect(body.style.getPropertyValue('--reading-size')).toBe('16px');
  expect(window.localStorage.getItem('touchstone.reading')).toContain('"fontSize":16');
});

test('没有打开笔记时整块阅读区不渲染', () => {
  render(<ReadingPane title="" doc={null} backlinks={[]} onOpenNote={() => {}} />);
  expect(screen.queryByLabelText('阅读区')).toBeNull();
  expect(screen.queryByText('打开一篇笔记后在这里阅读渲染结果。')).toBeNull();
});

test('指定 focusHeading 时滚动到对应章节并同步大纲高亮', async () => {
  render(
    <ReadingPane
      title="运维手册"
      doc={doc}
      backlinks={[]}
      onOpenNote={() => {}}
      focusHeading="备份"
    />,
  );

  await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
  expect(screen.getByRole('button', { name: '备份' })).toHaveClass('outline__item--active');
});

test('衬线字体与阅读宽度开关都写到阅读区变量', async () => {
  const { container } = render(
    <ReadingPane title="运维手册" doc={doc} backlinks={[]} onOpenNote={() => {}} />,
  );
  const body = container.querySelector('.reading-body') as HTMLElement;
  expect(body.style.getPropertyValue('--reading-max')).toBe('680px');

  await userEvent.click(screen.getByRole('button', { name: '切换衬线字体' }));
  expect(screen.getByRole('button', { name: '切换衬线字体' })).toHaveTextContent('衬线');
  expect(body.style.fontFamily).toBe('var(--font-serif)');

  await userEvent.click(screen.getByRole('button', { name: '切换阅读宽度' }));
  expect(body.style.getPropertyValue('--reading-max')).toBe('960px');
  expect(screen.getByRole('button', { name: '切换阅读宽度' })).toHaveTextContent('宽屏');

  await userEvent.click(screen.getByRole('button', { name: '减小字号' }));
  expect(body.style.getPropertyValue('--reading-size')).toBe('14px');
});

test('showOutline 为 false 时不渲染大纲导航', () => {
  render(
    <ReadingPane
      title="运维手册"
      doc={doc}
      backlinks={[]}
      onOpenNote={() => {}}
      showOutline={false}
    />,
  );
  expect(screen.queryByRole('navigation', { name: '文档大纲' })).toBeNull();
});
