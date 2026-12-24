import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { MarkdownView } from './MarkdownView';

test('表格对齐、任务列表与脚注同时渲染', () => {
  render(
    <MarkdownView
      source={
        '| 方案 | 成本 |\n| :--- | ---: |\n| 全量 | 高 |\n\n- [x] 完成\n- [ ] 未完成\n\n脚注[^1]\n\n[^1]: 注释内容'
      }
    />,
  );
  expect(screen.getByRole('table')).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: '成本' })).toHaveStyle({ textAlign: 'right' });
  expect(screen.getByLabelText('已完成')).toBeChecked();
  expect(screen.getByLabelText('未完成')).not.toBeChecked();
  expect(screen.getByRole('link', { name: '1' })).toHaveAttribute('href', '#fn-1');
  expect(screen.getByText('注释内容')).toBeInTheDocument();
});

test('双链渲染为可点击按钮并回传目标与章节', async () => {
  const onOpenWiki = vi.fn();
  render(<MarkdownView source="参见 [[备份策略#每日全量|每日备份]]" onOpenWiki={onOpenWiki} />);
  const link = screen.getByRole('button', { name: '每日备份' });
  await userEvent.click(link);
  expect(onOpenWiki).toHaveBeenCalledWith('备份策略', '每日全量');
});

test('内联标签渲染为标签按钮', async () => {
  const onOpenTag = vi.fn();
  render(<MarkdownView source="正文 #运维 收尾" onOpenTag={onOpenTag} />);
  await userEvent.click(screen.getByRole('button', { name: '#运维' }));
  expect(onOpenTag).toHaveBeenCalledWith('运维');
});

test('图片通过工作区解析器换成可查看地址', async () => {
  const resolveAsset = vi.fn(async () => 'data:image/png;base64,iVBORw0KGgo=');
  render(<MarkdownView source="![拓扑图](attachments/abc.png)" resolveAsset={resolveAsset} />);
  const image = await screen.findByRole('img', { name: '拓扑图' });
  expect(image).toHaveAttribute('src', 'data:image/png;base64,iVBORw0KGgo=');
  expect(resolveAsset).toHaveBeenCalledWith('attachments/abc.png');
});

test('图片缺失时给出可见占位而不是静默消失', async () => {
  render(
    <MarkdownView source="![拓扑图](attachments/missing.png)" resolveAsset={async () => null} />,
  );
  expect(await screen.findByRole('img', { name: '拓扑图' })).toHaveTextContent('图片未找到');
});

test('外部图片不自动联网，点击后才加载', async () => {
  render(<MarkdownView source="![远程](https://example.com/a.png)" />);
  expect(screen.queryByRole('img', { name: '远程' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '加载' }));
  expect(screen.getByRole('img', { name: '远程' })).toHaveAttribute(
    'src',
    'https://example.com/a.png',
  );
});

test('callout 使用 note 语义并显示标题', () => {
  render(<MarkdownView source={'> [!TIP] 小技巧\n> 先跑门禁'} />);
  const note = screen.getByRole('note');
  expect(note).toHaveTextContent('小技巧');
  expect(note).toHaveTextContent('先跑门禁');
});

test('白名单 HTML 渲染为 kbd，脚本按文本转义', () => {
  const { container } = render(
    <MarkdownView source={'按 <kbd>Ctrl</kbd> 保存\n\n<script>alert(1)</script>'} />,
  );
  expect(container.querySelector('kbd')).toHaveTextContent('Ctrl');
  expect(container.querySelector('script')).toBeNull();
  expect(container.textContent).toContain('<script>alert(1)</script>');
});

test('代码块显示语言并提供复制入口', async () => {
  render(<MarkdownView source={'```ts\nconst a = 1;\n```'} />);
  expect(screen.getByText('ts')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '复制' })).toBeInTheDocument();
});

test('标题带稳定锚点，重复标题自动去重', () => {
  const { container } = render(<MarkdownView source={'## 部署\n\n## 部署'} />);
  const headings = [...container.querySelectorAll('h2')];
  expect(headings.map((heading) => heading.id)).toEqual(['部署', '部署-1']);
});

test('外链只渲染 http/https，非法协议按文本保留', () => {
  const { container } = render(
    <MarkdownView source={'[正常](https://example.com) [危险](javascript:alert(1))'} />,
  );
  expect(screen.getByRole('link', { name: '正常' })).toHaveAttribute('href', 'https://example.com');
  expect(container.querySelector('a[href^="javascript:"]')).toBeNull();
  expect(container.textContent).toContain('危险');
});

test('对照翻译把译文卡片挂在对应原文段落后，并保留原文档结构', () => {
  const source = '# 总览\n\n第一段。\n\n第二段。';
  const { container } = render(
    <MarkdownView
      source={source}
      translation={{
        status: 'done',
        segments: [
          { index: 0, source: '# 总览', text: 'Overview' },
          { index: 1, source: '第一段。', text: 'First paragraph.' },
        ],
      }}
    />,
  );
  const cards = [...container.querySelectorAll('.md-translation')];
  expect(cards).toHaveLength(2);
  expect(cards[0]).toHaveTextContent('Overview');
  expect(cards[1]).toHaveTextContent('First paragraph.');
  // 卡片紧跟所属段落的块之后，标题与段落顺序不变。
  expect(cards[0]?.previousElementSibling?.tagName).toBe('H1');
  expect(cards[1]?.previousElementSibling?.tagName).toBe('P');
  expect(cards[1]?.previousElementSibling).toHaveTextContent('第一段。');
});

test('围栏代码块与公式块不挂译文卡片，段落序号按原文位置对齐', () => {
  const source = '# 总览\n\n```ts\nconst a = 1;\n```\n\n$$\nE=mc^2\n$$\n\n第一段。';
  const { container } = render(
    <MarkdownView
      source={source}
      translation={{
        status: 'done',
        segments: [
          { index: 0, source: '# 总览', text: 'Overview' },
          { index: 3, source: '第一段。', text: 'First paragraph.' },
        ],
      }}
    />,
  );
  const cards = [...container.querySelectorAll('.md-translation')];
  expect(cards).toHaveLength(2);
  expect(cards[0]).toHaveTextContent('Overview');
  expect(cards[1]).toHaveTextContent('First paragraph.');
  expect(cards[1]?.previousElementSibling?.tagName).toBe('P');
  expect(cards[1]?.previousElementSibling).toHaveTextContent('第一段。');
  // 代码块仍是独立块，后面紧跟公式块与正文，没有被译文卡片打断。
  expect(container.querySelector('pre')).not.toBeNull();
});

test('流式回填新增译文段时仍按原段落位置挂卡片', () => {
  const source = '# 总览\n\n第一段。\n\n第二段。';
  const base = { index: 0, source: '# 总览', text: 'Overview' };
  const { container, rerender } = render(
    <MarkdownView source={source} translation={{ status: 'streaming', segments: [base] }} />,
  );
  rerender(
    <MarkdownView
      source={source}
      translation={{
        status: 'streaming',
        segments: [base, { index: 2, source: '第二段。', text: 'Second paragraph.' }],
      }}
    />,
  );
  const cards = [...container.querySelectorAll('.md-translation')];
  expect(cards).toHaveLength(2);
  expect(cards[1]?.previousElementSibling).toHaveTextContent('第二段。');
});

test('未闭合的 HTML 不会吞掉后续正文', async () => {
  const { container } = render(<MarkdownView source={'<div>未闭合\n\n后续段落'} />);
  await waitFor(() => expect(container.textContent).toContain('后续段落'));
});

test('流式未闭合的代码围栏按代码块渲染，后续文本不被当作正文', () => {
  const { container } = render(
    <MarkdownView source={'说明文字\n\n```ts\nconst a = 1;\nconst b = 2;'} />,
  );
  const code = container.querySelector('pre code');
  expect(code?.textContent).toContain('const a = 1;');
  expect(code?.textContent).toContain('const b = 2;');
  expect(screen.queryByText('const b = 2;', { selector: 'p' })).toBeNull();
});
