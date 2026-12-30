import { expect, test } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VerdictHistory } from './VerdictHistory';

test('VerdictHistory 空历史显示占位说明', () => {
  render(<VerdictHistory history={[]} />);
  expect(screen.getByTestId('verdict-history')).toHaveTextContent('历史时间线（0）');
  expect(screen.getByTestId('verdict-history-empty')).toHaveTextContent('暂无历史记录');
});

test('VerdictHistory 倒序展示判定、时间、理由与证据/标注统计，非法时间原样显示', () => {
  render(
    <VerdictHistory
      history={[
        {
          at: '2026-12-30T00:00:00.000Z',
          verdict: 'open',
          reason: '',
          evidence: [],
          annotationCount: 0,
          summary: '创建记录：判定「待验证」',
        },
        {
          at: 'not-a-date',
          verdict: 'refuted',
          reason: '与来源矛盾',
          evidence: [{ kind: 'manual', text: '反例' }],
          annotationCount: 1,
          summary: '判定「待验证」→「证伪」',
        },
      ]}
    />,
  );
  const items = screen.getAllByTestId('verdict-history-item');
  expect(items).toHaveLength(2);
  expect(items[0]).toHaveTextContent('证伪');
  expect(items[0]).toHaveTextContent('not-a-date');
  expect(items[0]).toHaveTextContent('理由：与来源矛盾');
  expect(items[0]).toHaveTextContent('证据 1 条 · 句级标注 1 处');
  expect(items[1]).toHaveTextContent('创建记录：判定「待验证」');
  expect(items[1]).not.toHaveTextContent('证据');
});
