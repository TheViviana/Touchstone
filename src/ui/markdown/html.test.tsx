import { render } from '@testing-library/react';
import { expect, test } from 'vitest';
import { renderSafeHtml } from './html';

function renderNode(value: string) {
  return render(<div data-testid="root">{renderSafeHtml(value)}</div>);
}

test('details/summary 递归渲染为折叠块', () => {
  const { container } = renderNode('<details><summary>更多</summary>正文</details>');

  expect(container.querySelector('summary')).toHaveTextContent('更多');
  expect(container.querySelector('details')).toHaveTextContent('正文');
});

test('br 与自闭合的白名单标签都能保留', () => {
  const { container } = renderNode('第一行<br>第二行 <kbd>K</kbd><br/>');

  expect(container.querySelectorAll('br')).toHaveLength(2);
  expect(container.querySelector('kbd')).toHaveTextContent('K');
});

test('未知标签整体按文本输出，不生成元素', () => {
  const { container } = renderNode('<video src="a.mp4">');

  expect(container.querySelector('video')).toBeNull();
  expect(container.textContent).toBe('<video src="a.mp4">');
});

test('不配对的结束标签整体按文本输出', () => {
  const { container } = renderNode('文本</kbd>末尾');

  expect(container.querySelector('kbd')).toBeNull();
  expect(container.textContent).toBe('文本</kbd>末尾');
});

test('无法解析的标签片段按原文输出', () => {
  const { container } = renderNode('a <> b');

  expect(container.textContent).toBe('a <> b');
});

test('自闭合白名单标签与错配结束标签均安全处理', () => {
  const selfClosing = renderNode('<kbd/>');
  expect(selfClosing.container.querySelector('kbd')).not.toBeNull();
  selfClosing.unmount();

  const mismatched = renderNode('<b>粗</i>');
  expect(mismatched.container.querySelector('b')).toBeNull();
  expect(mismatched.container.textContent).toBe('<b>粗</i>');
});

test('空白输入返回空内容', () => {
  const { container } = renderNode('   ');

  expect(container.textContent).toBe('');
});
