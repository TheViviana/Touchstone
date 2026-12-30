import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { subscribeOpenSettings } from '../settings/settings-events';
import { ChatHeaderMenu } from './ChatHeaderMenu';
import { SkillPicker } from './SkillPicker';
import { skillVisual } from './skill-identity';

const services = createTestServices();
const { memoryStore, promptLibrary } = services.assistant;

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

function HeaderHarness({ disabled = false }: { disabled?: boolean }) {
  const [promptId, setPromptId] = useState<string | null>(null);
  return (
    <>
      <div data-testid="selected-prompt">{promptId ?? 'none'}</div>
      <ChatHeaderMenu promptId={promptId} onPrompt={setPromptId} disabled={disabled} />
    </>
  );
}

function SkillHarness({ disabled = false }: { disabled?: boolean }) {
  const [skillIds, setSkillIds] = useState<string[]>([]);
  return (
    <>
      <div data-testid="selected-skill">{skillIds.join(',') || 'none'}</div>
      <SkillPicker value={skillIds} onChange={setSkillIds} disabled={disabled} />
    </>
  );
}

test('ChatHeaderMenu 主题化提示词列表、回忆展开与资料库管理入口', async () => {
  const prompt = promptLibrary.save('chat', { name: '要点回答', content: '只用三行要点回答' });
  const events: string[] = [];
  const off = subscribeOpenSettings((page) => events.push(page));
  const { container } = renderWithServices(<HeaderHarness />, services);

  expect(screen.queryByTestId('chat-header-menu')).not.toBeInTheDocument();
  await userEvent.click(screen.getByTestId('chat-header-more'));
  expect(screen.getByTestId('chat-header-menu')).toBeVisible();
  expect(screen.getByRole('option', { name: '不使用提示词' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  expect(screen.getByRole('option', { name: prompt.name })).toHaveAttribute(
    'aria-selected',
    'false',
  );
  await userEvent.click(screen.getByRole('option', { name: prompt.name }));
  expect(screen.getByTestId('selected-prompt')).toHaveTextContent(prompt.id);
  expect(screen.queryByTestId('chat-header-menu')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('chat-header-more'));
  expect(screen.getByRole('option', { name: prompt.name })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await userEvent.click(screen.getByRole('option', { name: '不使用提示词' }));
  expect(screen.getByTestId('selected-prompt')).toHaveTextContent('none');

  await userEvent.click(screen.getByTestId('chat-header-more'));
  expect(screen.getByTestId('chat-memory-toggle')).toHaveTextContent('回忆 0 条');
  await userEvent.click(screen.getByTestId('chat-memory-toggle'));
  expect(screen.getByTestId('chat-memory-list')).toHaveTextContent('暂无回忆');
  await userEvent.click(screen.getByTestId('chat-memory-toggle'));
  expect(screen.queryByTestId('chat-memory-list')).not.toBeInTheDocument();

  memoryStore.collect('chat', '我偏好先结论后证据');
  memoryStore.collect('chat', '回答保持简短');
  await userEvent.click(screen.getByTestId('chat-memory-toggle'));
  expect(screen.getByTestId('chat-memory-toggle')).toHaveTextContent('回忆 2 条');
  expect(screen.getByTestId('chat-memory-list')).toHaveTextContent('我偏好先结论后证据');
  expect(screen.getByTestId('chat-memory-list')).toHaveTextContent('收集');

  await userEvent.click(screen.getByTestId('chat-manage-prompts'));
  expect(events).toEqual(['prompts']);
  expect(screen.queryByTestId('chat-header-menu')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('chat-header-more'));
  fireEvent.pointerDown(container);
  expect(screen.queryByTestId('chat-header-menu')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('chat-header-more'));
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByTestId('chat-header-menu')).not.toBeInTheDocument();
  off();
});

test('ChatHeaderMenu 不存在的提示词回退为不使用，禁用时不可展开', async () => {
  const prompt = promptLibrary.save('chat', { name: '已删除提示词', content: 'x' });
  promptLibrary.remove('chat', prompt.id);
  const { rerender } = renderWithServices(
    <ChatHeaderMenu promptId="missing" onPrompt={vi.fn()} disabled />,
    services,
  );
  expect(screen.getByTestId('chat-header-more')).toBeDisabled();
  rerender(<ChatHeaderMenu promptId="missing" onPrompt={vi.fn()} />);
  await userEvent.click(screen.getByTestId('chat-header-more'));
  expect(screen.getByRole('option', { name: '不使用提示词' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('SkillPicker 固定按钮列出技能，选中后自动收起，再次打开可叠加，点击空白或 Esc 收起', async () => {
  const skill = services.assistant.skillLibrary.save({ name: '引用规范', content: '编号引用' });
  const { container } = renderWithServices(<SkillHarness />, services);

  expect(screen.getByTestId('chat-skill-trigger')).toHaveTextContent('技能');
  await userEvent.click(screen.getByTestId('chat-skill-trigger'));
  expect(screen.getByTestId('chat-skill-menu')).toBeVisible();
  expect(screen.getAllByTestId('chat-skill-option')).toHaveLength(9);
  expect(screen.getByTestId('chat-skill-menu')).toHaveTextContent('内置');
  expect(screen.getByTestId('chat-skill-menu')).toHaveTextContent('再次打开可叠加');
  expect(screen.getByRole('option', { name: '不使用技能' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  // 选中一个技能后菜单立即收起。
  await userEvent.click(screen.getByRole('option', { name: /引用规范/ }));
  expect(screen.getByTestId('selected-skill')).toHaveTextContent(skill.id);
  expect(screen.queryByTestId('chat-skill-menu')).not.toBeInTheDocument();
  expect(screen.getByTestId('chat-skill-trigger')).toHaveTextContent('技能 1');
  expect(screen.getByTestId('chat-skill-trigger')).toHaveAttribute(
    'aria-label',
    `选择技能：已选 ${skill.name}`,
  );

  // 再次打开可继续叠加第二个技能，选中后再自动收起。
  await userEvent.click(screen.getByTestId('chat-skill-trigger'));
  expect(screen.getByTestId('chat-skill-menu')).toHaveTextContent('已选 1 个');
  expect(screen.getByRole('option', { name: /引用规范/ })).toHaveAttribute('aria-selected', 'true');
  await userEvent.click(screen.getByRole('option', { name: /头脑风暴/ }));
  expect(screen.getByTestId('selected-skill')).toHaveTextContent(
    `${skill.id},builtin-skill-brainstorming`,
  );
  expect(screen.queryByTestId('chat-skill-menu')).not.toBeInTheDocument();
  expect(screen.getByTestId('chat-skill-trigger')).toHaveTextContent('技能 2');

  // 重新打开取消勾选已选技能后同样收起。
  await userEvent.click(screen.getByTestId('chat-skill-trigger'));
  expect(screen.getByTestId('chat-skill-menu')).toHaveTextContent('已选 2 个');
  expect(screen.getByRole('option', { name: /引用规范/ })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('option', { name: /头脑风暴/ })).toHaveAttribute('aria-selected', 'true');
  await userEvent.click(screen.getByRole('option', { name: /引用规范/ }));
  expect(screen.getByTestId('selected-skill')).toHaveTextContent('builtin-skill-brainstorming');
  expect(screen.queryByTestId('chat-skill-menu')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('chat-skill-trigger'));
  await userEvent.click(screen.getByRole('option', { name: '不使用技能' }));
  expect(screen.getByTestId('selected-skill')).toHaveTextContent('none');
  expect(screen.queryByTestId('chat-skill-menu')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('chat-skill-trigger'));
  fireEvent.pointerDown(container);
  expect(screen.queryByTestId('chat-skill-menu')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('chat-skill-trigger'));
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByTestId('chat-skill-menu')).not.toBeInTheDocument();
});

test('SkillPicker 禁用时按钮不可点击', () => {
  renderWithServices(<SkillPicker value={[]} onChange={vi.fn()} disabled />, services);
  expect(screen.getByTestId('chat-skill-trigger')).toBeDisabled();
});

test('skillVisual 为内置技能分配固定图标与色相，用户技能按 id 稳定散列', () => {
  const builtinTones = new Set<number>();
  const builtinIcons = new Set<string>();
  for (const skill of services.assistant.skillLibrary.list()) {
    const visual = skillVisual(skill);
    builtinTones.add(visual.tone);
    builtinIcons.add(visual.icon);
  }
  expect(builtinTones.size).toBe(7);
  expect(builtinIcons.size).toBe(7);
  expect(skillVisual({ id: 'builtin-skill-brainstorming' })).toEqual({
    tone: 0,
    icon: 'sparkles',
  });

  const custom = skillVisual({ id: 'custom-skill-123' });
  expect(skillVisual({ id: 'custom-skill-123' })).toEqual(custom);
  expect(custom.tone).toBeGreaterThanOrEqual(0);
  expect(custom.tone).toBeLessThan(8);
  expect(custom.icon).toBeTruthy();
});
