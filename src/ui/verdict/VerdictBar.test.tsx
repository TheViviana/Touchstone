import { fireEvent, screen } from '@testing-library/react';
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

  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  expect(screen.getByTestId('verdict-review')).toBeInTheDocument();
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
  expect(screen.getByTestId('verdict-record-save')).toBeDisabled();
  expect(screen.getByTestId('verdict-review-toggle')).toHaveTextContent('收起结论记录');

  await userEvent.click(screen.getByTestId('verdict-review-toggle'));
  expect(screen.queryByTestId('verdict-review')).not.toBeInTheDocument();
  expect(screen.getByTestId('verdict-review-toggle')).toHaveTextContent('结论记录 · 已补充');
  expect(screen.getByText(/最近记录/)).toBeInTheDocument();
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
