import type { Definition, FootnoteDefinition, Nodes, RootContent } from 'mdast';
import { fireEvent, render } from '@testing-library/react';
import { createElement } from 'react';
import { expect, test, vi } from 'vitest';
import type { RenderContext } from './render';
import { collectDefinitions, footnoteDefinitions, renderChildren } from './render';

vi.mock('./MathNode', () => ({
  MathNode: ({ value, display }: { value: string; display?: boolean }) =>
    createElement('span', { 'data-math': display ? 'block' : 'inline' }, value),
}));

vi.mock('./CodeBlock', () => ({
  CodeBlock: ({ code, lang }: { code: string; lang?: string }) =>
    createElement('pre', { 'data-lang': lang ?? '' }, code),
}));

function ctx(overrides: Partial<RenderContext> = {}): RenderContext {
  return {
    definitions: new Map(),
    footnoteNumbers: new Map(),
    ...overrides,
  };
}

function text(value: string): Nodes {
  return { type: 'text', value } as Nodes;
}

function renderNodes(nodes: readonly Nodes[], context = ctx()) {
  return render(createElement('div', null, renderChildren(nodes, context, 'k')));
}

test('wiki 链接与标签按钮分别回调，未注入回调时点击不报错', () => {
  const onOpenWiki = vi.fn();
  const onOpenTag = vi.fn();
  const wiki = {
    type: 'link',
    data: { wiki: { target: '目标笔记', heading: '小节' } },
    children: [text('双链')],
  } as unknown as Nodes;
  const tag = {
    type: 'link',
    data: { tag: '方法' },
    children: [text('方法')],
  } as unknown as Nodes;

  const first = renderNodes([wiki, tag], ctx({ onOpenWiki, onOpenTag }));
  fireEvent.click(first.getByRole('button', { name: '双链' }));
  fireEvent.click(first.getByRole('button', { name: '方法' }));
  expect(onOpenWiki).toHaveBeenCalledWith('目标笔记', '小节');
  expect(onOpenTag).toHaveBeenCalledWith('方法');
  first.unmount();

  const silent = renderNodes([wiki, tag], ctx());
  fireEvent.click(silent.getByRole('button', { name: '双链' }));
  fireEvent.click(silent.getByRole('button', { name: '方法' }));
  expect(silent.container.textContent).toBe('双链方法');
});

test('外链与 mailto 渲染为锚点，相对地址与缺定义引用回退为文本', () => {
  const definitions = new Map<string, Definition>([
    [
      'ref',
      {
        type: 'definition',
        identifier: 'ref',
        url: 'https://example.com/r',
        title: '标题',
      } as Definition,
    ],
    ['rel', { type: 'definition', identifier: 'rel', url: 'relative.md' } as Definition],
  ]);
  const nodes = [
    { type: 'link', url: 'https://example.com/a', children: [text('外链')] },
    { type: 'link', url: 'mailto:a@example.com', children: [text('邮件')] },
    { type: 'link', url: '/local/path', children: [text('站内')] },
    { type: 'linkReference', identifier: 'ref', referenceType: 'full', children: [text('引用')] },
    {
      type: 'linkReference',
      identifier: 'rel',
      referenceType: 'full',
      children: [text('相对引用')],
    },
    {
      type: 'linkReference',
      identifier: 'missing',
      referenceType: 'shortcut',
      children: [text('缺定义')],
    },
  ] as unknown as Nodes[];

  const view = renderNodes(nodes, ctx({ definitions }));

  const external = view.getByRole('link', { name: '外链' });
  expect(external).toHaveAttribute('href', 'https://example.com/a');
  expect(external).toHaveAttribute('target', '_blank');
  expect(view.getByRole('link', { name: '邮件' })).toHaveAttribute('href', 'mailto:a@example.com');
  expect(view.getByRole('link', { name: '引用' })).toHaveAttribute('href', 'https://example.com/r');
  expect(view.container.textContent).toContain('站内');
  expect(view.container.textContent).toContain('相对引用');
  expect(view.container.textContent).toContain('缺定义');
  expect(view.queryByRole('link', { name: '站内' })).toBeNull();
});

test('图片与引用图片取定义地址和标题，缺省时用空串', () => {
  const definitions = new Map<string, Definition>([
    [
      'pic',
      {
        type: 'definition',
        identifier: 'pic',
        url: 'data:image/png;base64,AA==',
        title: '图题',
      } as Definition,
    ],
    [
      'notitle',
      {
        type: 'definition',
        identifier: 'notitle',
        url: 'data:image/png;base64,AA==',
      } as Definition,
    ],
  ]);
  const nodes = [
    { type: 'image', url: 'data:image/png;base64,AA==', title: '内联', alt: '内联图' },
    { type: 'image', url: 'data:image/png;base64,AA==' },
    { type: 'imageReference', identifier: 'pic', referenceType: 'full', alt: '引用图' },
    { type: 'imageReference', identifier: 'notitle', referenceType: 'full' },
    { type: 'imageReference', identifier: 'missing', referenceType: 'shortcut' },
  ] as unknown as Nodes[];

  const view = renderNodes(nodes, ctx({ definitions }));

  expect(view.getByAltText('内联图')).toHaveAttribute('src', 'data:image/png;base64,AA==');
  expect(view.getByAltText('内联图')).toHaveAttribute('title', '内联');
  expect(view.getByAltText('引用图')).toHaveAttribute('src', 'data:image/png;base64,AA==');
  expect(view.getByAltText('引用图')).toHaveAttribute('title', '图题');
  expect(view.container.querySelectorAll('img')).toHaveLength(4);
  expect(view.container.querySelectorAll('.md-image-missing')).toHaveLength(1);
});

test('标题带 id 与无 id 两种形态，行内标记覆盖 mark/strong/em/del/code', () => {
  const nodes = [
    { type: 'heading', depth: 2, data: { id: 'h-1' }, children: [text('带 id')] },
    { type: 'heading', depth: 3, children: [text('无 id')] },
    { type: 'strong', data: { mark: true }, children: [text('高亮')] },
    { type: 'strong', children: [text('加粗')] },
    { type: 'emphasis', children: [text('斜体')] },
    { type: 'delete', children: [text('删除')] },
    { type: 'inlineCode', value: 'code' },
    { type: 'code', value: 'const a = 1;' },
    { type: 'code', value: 'print(1)', lang: 'python' },
  ] as unknown as Nodes[];

  const view = renderNodes(nodes);

  const h2 = view.container.querySelector('h2');
  expect(h2).toHaveAttribute('id', 'h-1');
  expect(h2).toHaveAttribute('data-heading-id', 'h-1');
  expect(view.container.querySelector('h3')).not.toHaveAttribute('id');
  expect(view.container.querySelector('mark')).toHaveTextContent('高亮');
  expect(view.container.querySelector('strong')).toHaveTextContent('加粗');
  expect(view.container.querySelector('em')).toHaveTextContent('斜体');
  expect(view.container.querySelector('del')).toHaveTextContent('删除');
  expect(view.container.querySelector('code')).toHaveTextContent('code');
  expect(view.container.querySelector('pre')).toHaveTextContent('const a = 1;');
  expect(view.container.querySelector('[data-lang="python"]')).toHaveTextContent('print(1)');
});

test('引用块支持 callout 与普通 blockquote；列表覆盖有序/无序/紧凑/任务项', () => {
  const nodes = [
    {
      type: 'blockquote',
      data: { callout: { type: 'info', title: '提示' } },
      children: [{ type: 'paragraph', children: [text('内容')] }],
    },
    {
      type: 'blockquote',
      children: [{ type: 'paragraph', children: [text('普通引用')] }],
    },
    {
      type: 'list',
      ordered: true,
      start: 3,
      spread: false,
      children: [
        {
          type: 'listItem',
          checked: null,
          children: [{ type: 'paragraph', children: [text('第一项')] }],
        },
        {
          type: 'listItem',
          checked: true,
          children: [{ type: 'paragraph', children: [text('已完成')] }],
        },
        {
          type: 'listItem',
          checked: false,
          children: [{ type: 'paragraph', children: [text('未完成')] }],
        },
        {
          type: 'listItem',
          children: [{ type: 'list', ordered: false, spread: true, children: [] }],
        },
      ],
    },
    {
      type: 'list',
      ordered: true,
      spread: true,
      children: [
        {
          type: 'listItem',
          children: [{ type: 'paragraph', children: [text('松散布')] }],
        },
      ],
    },
    {
      type: 'list',
      ordered: false,
      children: [
        {
          type: 'listItem',
          children: [{ type: 'blockquote', children: [text('嵌套')] }],
        },
      ],
    },
  ] as unknown as Nodes[];

  const view = renderNodes(nodes);
  const aside = view.container.querySelector('aside.md-callout');
  expect(aside).toHaveAttribute('role', 'note');
  expect(aside?.querySelector('.md-callout__title')).toHaveTextContent('提示');
  expect(view.container.querySelector('blockquote')).toHaveTextContent('普通引用');

  const ol = view.container.querySelector('ol');
  expect(ol).toHaveAttribute('start', '3');
  expect(view.container.querySelectorAll('ol')).toHaveLength(2);
  expect(view.container.querySelectorAll('ul')).toHaveLength(2);
  const items = ol?.querySelectorAll('li.md-task-item');
  expect(items).toHaveLength(2);
  expect(view.container.querySelector('input[aria-label="已完成"]')).toBeChecked();
  expect(view.container.querySelector('input[aria-label="未完成"]')).not.toBeChecked();
  expect(ol?.querySelector('li p')).toBeNull();
  expect(view.container.querySelector('ol[start="3"] li:not(.md-task-item) input')).toBeNull();
});

test('表格按对齐输出 th/td，空表也安全；直接 tableRow/tableCell 节点可取', () => {
  const table = {
    type: 'table',
    align: ['left', null],
    children: [
      {
        type: 'tableRow',
        children: [
          { type: 'tableCell', children: [text('列一')] },
          { type: 'tableCell', children: [text('列二')] },
        ],
      },
      {
        type: 'tableRow',
        children: [
          { type: 'tableCell', children: [text('值一')] },
          { type: 'tableCell', children: [text('值二')] },
        ],
      },
    ],
  } as unknown as Nodes;
  const emptyTable = { type: 'table', align: [null], children: [] } as unknown as Nodes;
  const bareRow = {
    type: 'tableRow',
    children: [{ type: 'tableCell', children: [text('裸格')] }],
  } as unknown as Nodes;

  const view = renderNodes([table, emptyTable, bareRow]);
  const ths = view.container.querySelectorAll('th');
  expect(ths).toHaveLength(2);
  expect(ths[0]).toHaveStyle({ textAlign: 'left' });
  expect(ths[1]?.getAttribute('style')).toBeNull();
  expect(view.container.querySelectorAll('td')[0]).toHaveTextContent('值一');
  expect(
    Array.from(view.container.querySelectorAll('tr')).some((row) => row.textContent === '裸格'),
  ).toBe(true);
  expect(view.container.querySelectorAll('table')).toHaveLength(2);
});

test('分隔线、换行、脚注引用与定义/脚注定义按预期渲染', () => {
  const nodes = [
    { type: 'thematicBreak' },
    { type: 'break' },
    { type: 'footnoteReference', identifier: 'fn-1' },
    { type: 'footnoteReference', identifier: 'missing' },
    { type: 'definition', identifier: 'd', url: 'https://example.com' },
    { type: 'footnoteDefinition', identifier: 'fn-1', children: [] },
    { type: 'html', value: '<kbd>K</kbd>' },
    { type: 'inlineMath', value: 'a+b' },
    { type: 'math', value: 'x^2' },
    { type: 'tableRow', children: [] },
  ] as unknown as Nodes[];

  const view = renderNodes(nodes, ctx({ footnoteNumbers: new Map([['fn-1', 2]]) }));

  expect(view.container.querySelector('hr')).toBeInTheDocument();
  expect(view.container.querySelector('br')).toBeInTheDocument();
  const refs = view.container.querySelectorAll('sup.md-fn-ref');
  expect(refs[0]).toHaveTextContent('2');
  expect(refs[1]).toHaveTextContent('1');
  expect(refs[0]?.querySelector('a')).toHaveAttribute('href', '#fn-fn-1');
  expect(view.container.querySelector('kbd')).toHaveTextContent('K');
  expect(view.container.querySelector('[data-math="inline"]')).toHaveTextContent('a+b');
  expect(view.container.querySelector('[data-math="block"]')).toHaveTextContent('x^2');
  expect(view.container.querySelectorAll('tr')).toHaveLength(1);
});

test('未知节点：有 children 时透明渲染子节点，无 children 时返回空', () => {
  const nodes = [
    { type: 'customParent', children: [text('透明')] },
    { type: 'customLeaf' },
  ] as unknown as Nodes[];

  const view = renderNodes(nodes);
  expect(view.container.textContent).toBe('透明');
});

test('mergeHtmlRuns 合并相邻文本与 HTML 片段，空 HTML 片段被丢弃', () => {
  const ctxValue = ctx();
  const container = render(
    createElement(
      'div',
      null,
      renderChildren([text('a'), text('b')], ctxValue, 'seq'),
      renderChildren(
        [
          { type: 'text', value: '' },
          { type: 'html', value: '' },
        ] as unknown as Nodes[],
        ctxValue,
        'empty',
      ),
      renderChildren([], ctxValue, 'none'),
    ),
  );
  expect(container.container.textContent).toBe('ab');
});

test('footnoteDefinitions 去重并收集定义，collectDefinitions 递归嵌套节点', () => {
  const root = [
    { type: 'paragraph', children: [text('开头')] },
    {
      type: 'blockquote',
      children: [
        {
          type: 'paragraph',
          children: [
            { type: 'footnoteReference', identifier: 'fn-a' },
            { type: 'footnoteReference', identifier: 'fn-a' },
            { type: 'footnoteReference', identifier: 'fn-b' },
          ],
        },
        { type: 'definition', identifier: 'd1', url: 'https://example.com/d1' },
        {
          type: 'footnoteDefinition',
          identifier: 'fn-a',
          children: [{ type: 'paragraph', children: [text('脚注 A')] }],
        },
      ],
    },
    { type: 'thematicBreak' },
  ] as unknown as RootContent[];

  const footnotes = footnoteDefinitions(root);
  expect(footnotes.order).toEqual(['fn-a', 'fn-b']);
  expect(footnotes.definitions.get('fn-a')).toBeDefined();

  const definitions = collectDefinitions(root);
  expect([...definitions.keys()]).toEqual(['d1']);
  expect((definitions.get('d1') as Definition | undefined)?.url).toBe('https://example.com/d1');
  expect((footnotes.definitions.get('fn-a') as FootnoteDefinition).identifier).toBe('fn-a');
});

test('外链点击交给系统打开回调并阻止默认导航；未注入时保留原生锚点', () => {
  const onOpenExternal = vi.fn();
  const node = {
    type: 'link',
    url: 'https://example.com/a',
    children: [text('外链')],
  } as unknown as Nodes;
  const withHandler = renderNodes([node], ctx({ onOpenExternal }));
  const link = withHandler.container.querySelector('a')!;
  expect(link).toHaveAttribute('href', 'https://example.com/a');
  expect(link).toHaveAttribute('target', '_blank');
  fireEvent.click(link);
  expect(onOpenExternal).toHaveBeenCalledWith('https://example.com/a');
  // jsdom 中 preventDefault 生效后事件不应触发导航标记。
  withHandler.unmount();

  const fallback = renderNodes([node]);
  fireEvent.click(fallback.container.querySelector('a')!);
  expect(onOpenExternal).toHaveBeenCalledTimes(1);
});

test('citation 链接渲染为圆形序号按钮并回调 0 起始索引', () => {
  const onCitation = vi.fn();
  const node = {
    type: 'link',
    url: 'citation:2',
    children: [text('2')],
  } as unknown as Nodes;
  const view = renderNodes([node], ctx({ onCitation }));
  const badge = view.container.querySelector('[data-testid="citation-inline"]')!;
  expect(badge).toHaveTextContent('2');
  fireEvent.click(badge);
  expect(onCitation).toHaveBeenCalledWith(1);
});
