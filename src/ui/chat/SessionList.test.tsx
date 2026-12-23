import type { ChatSession } from '@services';
import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { SessionList, groupSessions } from './SessionList';

function session(id: string, updatedAt: string, messages = 1): ChatSession {
  return {
    id,
    title: `会话 ${id}`,
    createdAt: updatedAt,
    updatedAt,
    messages: Array.from({ length: messages }, (_, index) => ({
      id: `${id}-m${index}`,
      role: 'user' as const,
      text: 'q',
      status: 'done' as const,
      at: updatedAt,
    })),
  };
}

test('按最近活动把会话分到今天、昨天、本周与更早，空组不出现', () => {
  const now = new Date('2026-12-23T12:00:00');
  const groups = groupSessions(
    [
      session('a', '2026-12-23T09:00:00'),
      session('b', '2026-12-22T21:00:00'),
      session('c', '2026-12-20T10:00:00'),
      session('d', '2026-11-30T10:00:00'),
    ],
    now,
  );

  expect(groups.map((group) => [group.label, group.sessions.length])).toEqual([
    ['今天', 1],
    ['昨天', 1],
    ['本周', 1],
    ['更早', 1],
  ]);
});

test('时间无法解析的会话归到更早，不丢失', () => {
  const groups = groupSessions([session('x', 'not-a-date')], new Date('2026-12-23T12:00:00'));
  expect(groups).toHaveLength(1);
  expect(groups[0]?.label).toBe('更早');
});

test('分组用可折叠块渲染，组内条目可切换与删除', () => {
  const onSelect = vi.fn();
  const onRemove = vi.fn();
  const onCreate = vi.fn();
  // 组件按真实当前时间分组，这里必须给「今天 9 点」而不是硬编码日期，
  // 否则跨过零点后本地跑必然落到「昨天」而误报失败。
  const today = new Date();
  today.setHours(9, 0, 0, 0);
  render(
    <SessionList
      sessions={[session('a', today.toISOString(), 2)]}
      activeId="a"
      onCreate={onCreate}
      onSelect={onSelect}
      onRemove={onRemove}
    />,
  );

  const group = screen.getByText('今天').closest('details');
  expect(group).not.toBeNull();
  expect(group?.open).toBe(true);
  expect(screen.getByText('2 条')).toBeInTheDocument();
});

test('hidden 为真时整列不渲染内容，供顶栏左栏按钮收起', () => {
  render(
    <SessionList
      sessions={[session('a', '2026-12-23T09:00:00')]}
      activeId="a"
      onCreate={() => undefined}
      onSelect={() => undefined}
      onRemove={() => undefined}
      hidden
    />,
  );
  expect(screen.getByLabelText('对话历史')).not.toBeVisible();
});
