import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { parseArticleOutline, parseMarkdownDocument } from '@kernel';
import { MarkdownView } from '../markdown/MarkdownView';
import { ArticleOutline } from './ArticleOutline';

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** 确定性驱动：接管 rAF 由测试手动 flush，用假定时器推进组件内 160ms 重试，
 *  不再依赖 setTimeout 等待，消除慢机上的时序偶发波动。 */
function setupFrames() {
  vi.useFakeTimers();
  const frames: FrameRequestCallback[] = [];
  const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.push(callback);
    return frames.length;
  });
  const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
  return {
    flush() {
      act(() => {
        for (const callback of frames.splice(0)) callback(0);
      });
    },
    advanceRetry() {
      act(() => {
        vi.advanceTimersByTime(160);
      });
    },
    restore() {
      raf.mockRestore();
      cancel.mockRestore();
      vi.useRealTimers();
    },
  };
}

test('每个标题一个点，悬停显示级别与标题，点击跳转阅读标题', async () => {
  const host = document.createElement('div');
  host.innerHTML = '<h2 data-heading-id="a">部署</h2><h3 data-heading-id="b">回滚</h3>';
  document.body.append(host);
  const hostRef = createRef<HTMLElement>();
  hostRef.current = host;

  const items = parseArticleOutline('# 概览\n\n## 部署\n\n### 回滚');
  render(<ArticleOutline items={items} mode="read" hostRef={hostRef} />);

  const nav = screen.getByRole('navigation', { name: '文章大纲' });
  const dots = [...nav.querySelectorAll('button')];
  expect(dots).toHaveLength(3);
  expect(screen.getByRole('button', { name: '二级标题：部署' })).toBeInTheDocument();

  await userEvent.hover(screen.getByRole('button', { name: '三级标题：回滚' }));
  expect(screen.getByText('三级标题')).toBeInTheDocument();

  // 源标题顺序映射到渲染标题：第 2、3 个条目对应 h2/h3。
  await userEvent.click(screen.getByRole('button', { name: '二级标题：部署' }));
  expect(Element.prototype.scrollIntoView).toHaveBeenCalled();

  host.remove();
});

test('编辑模式点击回传源码行号', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const hostRef = createRef<HTMLElement>();
  hostRef.current = host;
  const onJumpToLine = vi.fn();
  const items = parseArticleOutline('# 概览\n\n## 部署');

  render(
    <ArticleOutline
      items={items}
      mode="edit"
      hostRef={hostRef}
      onJumpToLine={onJumpToLine}
      getLineTop={() => 100}
    />,
  );
  await userEvent.click(screen.getByRole('button', { name: '二级标题：部署' }));
  expect(onJumpToLine).toHaveBeenCalledWith(3);

  host.remove();
});

test('滚轮驱动正文滚动，聚焦显示标签，离开热区收起', async () => {
  const host = document.createElement('div');
  Object.defineProperty(host, 'scrollTop', { value: 0, writable: true });
  host.innerHTML = '<h2 data-heading-id="a">部署</h2>';
  document.body.append(host);
  const hostRef = createRef<HTMLElement>();
  hostRef.current = host;
  const items = parseArticleOutline('# 概览\n\n## 部署');

  const { container } = render(<ArticleOutline items={items} mode="read" hostRef={hostRef} />);
  const zone = container.querySelector<HTMLElement>('.outline-zone');
  if (zone === null) throw new Error('缺少热区');
  fireEvent.wheel(zone, { deltaY: 120 });
  expect(host.scrollTop).toBe(120);

  fireEvent.pointerEnter(zone);
  const dot = screen.getByRole('button', { name: '二级标题：部署' });
  fireEvent.focus(dot);
  expect(screen.getByText('二级标题')).toBeInTheDocument();
  fireEvent.blur(dot);
  fireEvent.pointerLeave(zone);
  expect(screen.queryByText('二级标题')).toBeNull();

  host.remove();
});

test('单个标题与缺失滚动容器时热区滚轮、点击都安全', async () => {
  const host = document.createElement('div');
  const hostRef = createRef<HTMLElement>();
  hostRef.current = host;
  const items = parseArticleOutline('# 只有一个标题');
  const { container } = render(<ArticleOutline items={items} mode="edit" hostRef={hostRef} />);
  const zone = container.querySelector<HTMLElement>('.outline-zone');
  if (zone === null) throw new Error('缺少热区');
  // 编辑模式没有 .cm-scroller：滚轮安全空转。
  fireEvent.wheel(zone, { deltaY: 90 });
  // 未提供 onJumpToLine：点击只更新高亮，不抛错。
  await userEvent.click(screen.getByRole('button', { name: '一级标题：只有一个标题' }));
  expect(screen.getByRole('button', { name: '一级标题：只有一个标题' })).toHaveAttribute(
    'aria-current',
    'location',
  );
});

test('宿主缺失或编辑模式缺少行坐标时滚轮与滚动监听安全降级', () => {
  const frames = setupFrames();
  const hostRef = createRef<HTMLElement>();
  const items = parseArticleOutline('# 总览\n\n## 部署');
  const { container, rerender, unmount } = render(
    <ArticleOutline items={items} mode="edit" hostRef={hostRef} />,
  );
  const zone = container.querySelector<HTMLElement>('.outline-zone');
  if (zone === null) throw new Error('缺少热区');
  fireEvent.wheel(zone, { deltaY: 40 });
  frames.flush();

  const host = document.createElement('div');
  host.innerHTML = '<h1 data-heading-id="a">总览</h1><h2 data-heading-id="b">部署</h2>';
  hostRef.current = host;
  rerender(<ArticleOutline items={items} mode="edit" hostRef={hostRef} getLineTop={() => null} />);
  frames.flush();
  fireEvent.scroll(host);
  frames.flush();
  // 160ms 重试定时器与 window resize 监听同样只排队 rAF，手动推进验证安全。
  frames.advanceRetry();
  frames.flush();
  fireEvent(window, new Event('resize'));
  frames.flush();

  expect(screen.getByRole('navigation', { name: '文章大纲' })).toBeInTheDocument();
  unmount();
  frames.restore();
});

test('没有标题时不渲染点阵', () => {
  const hostRef = createRef<HTMLElement>();
  const { container } = render(<ArticleOutline items={[]} mode="read" hostRef={hostRef} />);
  expect(container.querySelector('.outline-zone')).toBeNull();
});

test('REG-021 阅读态内容不足一屏时，点击高亮不会被滚动重算覆盖', () => {
  const frames = setupFrames();
  const host = document.createElement('div');
  host.innerHTML = '<h1 data-heading-id="a">总览</h1><h2 data-heading-id="b">部署</h2>';
  document.body.append(host);
  const hostRef = createRef<HTMLElement>();
  hostRef.current = host;
  const items = parseArticleOutline('# 总览\n\n## 部署');

  render(<ArticleOutline items={items} mode="read" hostRef={hostRef} />);
  frames.flush();

  // jsdom 里 scrollHeight 与 clientHeight 都是 0，等价于真实浏览器的「内容不足一屏」：
  // 此时重算必须让位给点击意图，否则点第一个标题会被算成第二个。
  fireEvent.click(screen.getByRole('button', { name: '一级标题：总览' }));
  expect(screen.getByRole('button', { name: '一级标题：总览' })).toHaveAttribute(
    'aria-current',
    'location',
  );
  fireEvent.scroll(host);
  frames.flush();

  expect(screen.getByRole('button', { name: '一级标题：总览' })).toHaveAttribute(
    'aria-current',
    'location',
  );

  frames.restore();
  host.remove();
});

test('阅读态可滚动时按阅读线把当前章节标为高亮', () => {
  const frames = setupFrames();
  const host = document.createElement('div');
  host.innerHTML = '<h1 data-heading-id="a">总览</h1><h2 data-heading-id="b">部署</h2>';
  // 有可滚动余量时才走「最后一个越过阅读线的标题」这条计算路径。
  Object.defineProperty(host, 'clientHeight', { configurable: true, value: 100 });
  Object.defineProperty(host, 'scrollHeight', { configurable: true, value: 600 });
  document.body.append(host);
  const hostRef = createRef<HTMLElement>();
  hostRef.current = host;
  const items = parseArticleOutline('# 总览\n\n## 部署');

  render(<ArticleOutline items={items} mode="read" hostRef={hostRef} />);
  frames.flush();
  expect(screen.getByRole('button', { name: '二级标题：部署' })).toHaveAttribute(
    'aria-current',
    'location',
  );
  fireEvent.scroll(host);
  frames.flush();

  expect(screen.getByRole('button', { name: '二级标题：部署' })).toHaveAttribute(
    'aria-current',
    'location',
  );

  frames.restore();
  host.remove();
});

test('点阵条目与阅读态顶层标题一一对应：列表分隔线、项内标题不再造成错位', async () => {
  const source = '- 第一项\n---\n\n# 真标题\n\n- 项\n  # 项内标题\n\n## 结尾';
  const scrolled: Element[] = [];
  Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
    scrolled.push(this);
  });
  const host = document.createElement('div');
  document.body.append(host);
  render(<MarkdownView source={source} document={parseMarkdownDocument(source)} />, {
    container: host,
  });
  const hostRef = createRef<HTMLElement>();
  hostRef.current = host;
  const items = parseArticleOutline(source);
  render(<ArticleOutline items={items} mode="read" hostRef={hostRef} />);

  const headings = [...host.querySelectorAll<HTMLElement>('.markdown-view > [data-heading-id]')];
  expect(headings.map((heading) => heading.textContent)).toEqual(['真标题', '结尾']);
  expect(items.map((item) => item.text)).toEqual(['真标题', '结尾']);
  const nav = screen.getByRole('navigation', { name: '文章大纲' });
  expect(nav.querySelectorAll('button')).toHaveLength(headings.length);

  await userEvent.click(screen.getByRole('button', { name: '二级标题：结尾' }));
  expect(scrolled.at(-1)).toBe(headings[1]);
  host.remove();
});
