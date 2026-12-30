import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { MarkdownView } from './MarkdownView';

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = '';
  delete document.documentElement.dataset.locale;
});

function englishServices() {
  const services = createTestServices();
  services.locale.set('en');
  return services;
}

test('English：代码块复制/下载、任务项与脚注 UI 文案为英文，用户内容与代码保持原样', async () => {
  const services = englishServices();
  renderWithServices(
    <MarkdownView
      source={
        '# 用户标题\n\n- [x] 已完成事项\n- [ ] 未完成事项\n\n```ts\nconst label = "你好";\n```\n\n脚注[^1]\n\n[^1]: 注释内容'
      }
    />,
    services,
  );

  expect(screen.getByRole('heading', { name: '用户标题' })).toBeInTheDocument();
  expect(screen.getByLabelText('Done')).toBeChecked();
  expect(screen.getByLabelText('Not done')).not.toBeChecked();
  expect(screen.getByText('已完成事项')).toBeInTheDocument();

  const copy = screen.getByRole('button', { name: 'Copy' });
  await userEvent.click(copy);
  expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument();
  expect(document.querySelector('pre code')).toHaveTextContent('const label = "你好";');

  expect(screen.getByRole('region', { name: 'Footnotes' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Back to text' })).toBeInTheDocument();
});

test('English：图片缺失/外部图片/加载占位为英文，用户 alt 不翻译', async () => {
  const services = englishServices();
  renderWithServices(
    <MarkdownView
      source={'![拓扑图](attachments/missing.png)\n\n![远程](https://example.com/a.png)'}
      resolveAsset={async () => null}
    />,
    services,
  );

  expect(await screen.findByRole('img', { name: '拓扑图' })).toHaveTextContent(
    'Image not found: attachments/missing.png',
  );
  expect(screen.getByText('External image: 远程')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Load' }));
  expect(screen.getByRole('img', { name: '远程' })).toHaveAttribute(
    'src',
    'https://example.com/a.png',
  );
});
