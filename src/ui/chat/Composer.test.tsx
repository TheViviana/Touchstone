import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { ReactElement } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { Composer } from './Composer';

const services = createTestServices();
const render = (ui: ReactElement) => renderWithServices(ui, services);

afterEach(() => {
  window.localStorage.clear();
});

function Harness({
  onSend,
  disabled = false,
}: {
  onSend: (question: string, skillId?: string | null) => void;
  disabled?: boolean;
}) {
  const [skillId, setSkillId] = useState<string | null>(null);
  return (
    <Composer
      disabled={disabled}
      onSend={onSend}
      skillId={skillId}
      onSkillChange={setSkillId}
      toolbar={<span data-testid="toolbar-slot">工具</span>}
    />
  );
}

test('输入 / 自动唤出技能菜单，支持筛选、方向键选择与 /技能名 直接调用', async () => {
  const outline = services.assistant.skillLibrary.save({
    name: '要点提炼',
    content: '只列三条要点',
    description: '压缩长文',
  });
  services.assistant.skillLibrary.save({
    name: '引用规范',
    content: '每个结论后标引用',
    description: '学术引用',
  });
  const onSend = vi.fn();
  render(<Harness onSend={onSend} />);
  const input = screen.getByLabelText('向知识库提问');

  expect(screen.getByTestId('toolbar-slot').closest('.chat-composer__tools')).not.toBeNull();
  await userEvent.type(input, '/');
  expect(await screen.findByTestId('chat-slash-menu')).toHaveTextContent('/ 调用技能');
  expect(screen.getAllByTestId('chat-slash-option')).toHaveLength(2);
  await userEvent.type(input, '引用');
  expect(screen.getByTestId('chat-slash-menu')).toHaveTextContent('匹配「引用」');
  expect(screen.getAllByTestId('chat-slash-option')).toHaveLength(1);
  await userEvent.keyboard('{Enter}');
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();
  expect(input).toHaveValue('');
  expect(screen.getByTestId('chat-active-skill')).toHaveTextContent('技能：引用规范');

  await userEvent.click(screen.getByLabelText('移除技能 引用规范'));
  expect(screen.queryByTestId('chat-active-skill')).not.toBeInTheDocument();

  // 直接输入 /技能名 问题：发送时拆出技能名，问题正文单独交给检索。
  await userEvent.type(input, '/要点提炼 帮我压缩这篇文');
  await userEvent.click(screen.getByTestId('chat-send'));
  expect(onSend).toHaveBeenCalledWith('帮我压缩这篇文', outline.id);
  expect(screen.getByTestId('chat-active-skill')).toHaveTextContent('技能：要点提炼');
});

test('斜杠菜单无匹配可关闭，方向键选择，未识别的 / 开头发送原文', async () => {
  services.assistant.skillLibrary.save({ name: 'Alpha', content: 'a' });
  services.assistant.skillLibrary.save({ name: 'Beta', content: 'b' });
  const onSend = vi.fn();
  render(<Harness onSend={onSend} />);
  const input = screen.getByLabelText('向知识库提问');

  await userEvent.type(input, '/no-such');
  expect(await screen.findByText('没有匹配的技能')).toBeInTheDocument();
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();
  await userEvent.clear(input);

  await userEvent.type(input, '/');
  await userEvent.keyboard('{ArrowDown}{ArrowUp}{ArrowUp}{Enter}');
  expect(screen.getByTestId('chat-active-skill')).toHaveTextContent(/技能：(Alpha|Beta)/);

  await userEvent.click(screen.getByLabelText(/移除技能/));
  await userEvent.type(input, '/unknown 原样提问');
  await userEvent.click(screen.getByTestId('chat-send'));
  expect(onSend).toHaveBeenCalledWith('/unknown 原样提问');
});

test('没有技能时输入 / 提示去设置添加，空匹配回车关闭菜单且不发送', async () => {
  const onSend = vi.fn();
  render(<Harness onSend={onSend} />);
  const input = screen.getByLabelText('向知识库提问');
  await userEvent.type(input, '/');
  expect(await screen.findByText(/还没有技能/)).toBeInTheDocument();
  await userEvent.keyboard('{Enter}');
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();
  expect(input).toHaveValue('/');
  expect(onSend).not.toHaveBeenCalled();
});

test('语音输入转写文本追加到输入草稿，已有内容时以空格分隔', async () => {
  const { configureDictation } = await import('../dictation/dictation-runtime');
  configureDictation(
    {
      listModels: vi.fn(async () => ['whisper-1']),
      probe: vi.fn(async () => ({ model: 'whisper-1', models: ['whisper-1'] })),
      transcribe: vi.fn(async () => ({ text: '语音补全', model: 'whisper-1' })),
    },
    () => ({
      start: vi.fn(async () => undefined),
      stop: vi.fn(async () => ({
        bytes: new Uint8Array([1]),
        mediaType: 'audio/webm',
        filename: 'audio.webm',
      })),
      cancel: vi.fn(),
    }),
  );
  try {
    render(<Harness onSend={vi.fn()} />);
    const input = screen.getByLabelText('向知识库提问');
    await userEvent.type(input, '已有问题');
    await userEvent.click(screen.getByTestId('chat-dictation-mic'));
    await screen.findByTestId('chat-dictation-timer');
    await userEvent.click(screen.getByTestId('chat-dictation-mic'));
    await vi.waitFor(() => expect(input).toHaveValue('已有问题 语音补全'));
  } finally {
    configureDictation(undefined);
  }
});
