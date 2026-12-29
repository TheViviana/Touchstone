import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { VerdictBar } from './VerdictBar';

const services = createTestServices();
const render = (ui: ReactElement) => renderWithServices(ui, services);

afterEach(() => {
  window.localStorage.clear();
});

test('VerdictBar 切换判定并保存理由与多条证据', async () => {
  const onVerdict = vi.fn();
  const { rerender } = render(<VerdictBar noteId="note-1" verdict="open" onVerdict={onVerdict} />);
  await userEvent.click(screen.getByRole('button', { name: '支持' }));
  expect(onVerdict).toHaveBeenCalledWith('supported');
  rerender(<VerdictBar noteId="note-1" verdict="supported" onVerdict={onVerdict} />);

  const toggle = screen.getByTestId('verdict-review-toggle');
  // 结论记录以浮窗承载，触发按钮在第一排带描边，文案固定不随开合变化。
  expect(toggle).toHaveClass('button');
  expect(toggle).toHaveTextContent('结论记录');
  await userEvent.click(toggle);
  expect(screen.getByTestId('verdict-review')).toBeInTheDocument();
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByTestId('verdict-record-save')).toBeDisabled();
  await userEvent.type(screen.getByLabelText('判定理由'), ' 原文与统计一致 ');
  fireEvent.change(screen.getByLabelText('证据与引用'), {
    target: { value: '第 1 页\n https://example.org/ref \n\n' },
  });
  expect(screen.getByTestId('verdict-record-save')).toBeEnabled();
  await userEvent.click(screen.getByTestId('verdict-record-save'));

  const record = services.assistant.verdictRecords.get('note-1');
  expect(record).toMatchObject({
    noteId: 'note-1',
    verdict: 'supported',
    reason: '原文与统计一致',
    evidence: ['第 1 页', 'https://example.org/ref'],
  });
  expect(record?.updatedAt).not.toBe('');
  // 保存后浮窗保持打开并显示时间，按钮回到禁用态。
  expect(screen.getByTestId('verdict-record-save')).toBeDisabled();
  expect(screen.getByText(/已记录于/)).toBeInTheDocument();
  expect(toggle).toHaveTextContent('结论记录');
  expect(toggle).not.toHaveTextContent('已补充');
  expect(toggle).toHaveAttribute('data-recorded', 'true');
  expect(toggle.querySelector('.verdict-record-dot')).not.toBeNull();

  await userEvent.keyboard('{Escape}');
  expect(screen.queryByTestId('verdict-review')).not.toBeInTheDocument();
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('VerdictBar 切换笔记时载入对应记录，保存异常就地提示', async () => {
  services.assistant.verdictRecords.save({
    noteId: 'note-1',
    verdict: 'refuted',
    reason: '旧理由',
    evidence: ['旧证据'],
  });
  const { rerender } = render(<VerdictBar noteId="note-1" verdict="refuted" onVerdict={vi.fn()} />);
  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  expect(screen.getByLabelText('判定理由')).toHaveValue('旧理由');
  expect(screen.getByLabelText('证据与引用')).toHaveValue('旧证据');

  rerender(<VerdictBar noteId="note-2" verdict="open" onVerdict={vi.fn()} />);
  // 切换笔记时记录浮窗自动收起，重新点开看到的是新笔记的空记录。
  expect(screen.queryByTestId('verdict-review')).not.toBeInTheDocument();
  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  expect(screen.getByLabelText('判定理由')).toHaveValue('');
  const spy = vi.spyOn(Storage.prototype, 'setItem');
  // 保存本身不依赖 localStorage 成功：模拟 save 抛错走错误提示分支。
  const saveSpy = vi.spyOn(services.assistant.verdictRecords, 'save').mockImplementation(() => {
    throw new Error('磁盘只读');
  });
  fireEvent.change(screen.getByLabelText('判定理由'), { target: { value: '理由' } });
  await userEvent.click(screen.getByTestId('verdict-record-save'));
  expect(screen.getByText('磁盘只读')).toBeInTheDocument();
  saveSpy.mockRestore();
  spy.mockRestore();
});

test('待验证且未记录理由时，⚠ 标记点开才显示结论检验整句，记录后自动消失', async () => {
  const { rerender } = render(<VerdictBar noteId="note-adv" verdict="open" onVerdict={vi.fn()} />);
  expect(screen.queryByTestId('verdict-advisory')).not.toBeInTheDocument();
  const trigger = screen.getByTestId('verdict-advisory-trigger');
  // ⚠ 独立挂在三态分段右侧，不占分段宽度。
  expect(screen.getByRole('group', { name: '结论检验' })).not.toContainElement(trigger);
  await userEvent.click(trigger);
  const advisory = screen.getByTestId('verdict-advisory');
  expect(advisory).toHaveTextContent('当前为「待验证」且尚未记录理由/证据');
  expect(advisory).toHaveTextContent('不阻断发布');
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByTestId('verdict-advisory')).not.toBeInTheDocument();
  await userEvent.click(trigger);
  await userEvent.click(trigger);
  expect(screen.queryByTestId('verdict-advisory')).not.toBeInTheDocument();

  rerender(<VerdictBar noteId="note-adv" verdict="supported" onVerdict={vi.fn()} />);
  expect(screen.queryByTestId('verdict-advisory-trigger')).not.toBeInTheDocument();

  rerender(<VerdictBar noteId="note-adv" verdict="open" onVerdict={vi.fn()} />);
  expect(screen.getByTestId('verdict-advisory-trigger')).toBeInTheDocument();
  services.assistant.verdictRecords.save({
    noteId: 'note-adv',
    verdict: 'open',
    reason: '已核对原文',
    evidence: [],
  });
  await waitFor(() =>
    expect(screen.queryByTestId('verdict-advisory-trigger')).not.toBeInTheDocument(),
  );
});
