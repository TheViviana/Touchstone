import { fireEvent, screen } from '@testing-library/react';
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
  onSend: (question: string, skillIds?: string[]) => void;
  disabled?: boolean;
}) {
  const [skillIds, setSkillIds] = useState<string[]>([]);
  return (
    <Composer
      disabled={disabled}
      onSend={onSend}
      skillIds={skillIds}
      onSkillChange={setSkillIds}
      toolbar={<span data-testid="toolbar-slot">工具</span>}
      controls={<span data-testid="controls-slot">模型</span>}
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
  expect(screen.getByTestId('controls-slot').closest('.chat-composer__controls')).not.toBeNull();
  await userEvent.type(input, '/');
  expect(await screen.findByTestId('chat-slash-menu')).toHaveTextContent('/ 调用技能');
  // 2 个用户技能 + 7 个内置技能。
  expect(screen.getAllByTestId('chat-slash-option')).toHaveLength(9);
  expect(screen.getByTestId('chat-slash-menu')).toHaveTextContent('/头脑风暴');
  await userEvent.type(input, '引用');
  expect(screen.getByTestId('chat-slash-menu')).toHaveTextContent('匹配「引用」');
  expect(screen.getAllByTestId('chat-slash-option')).toHaveLength(1);
  await userEvent.keyboard('{Enter}');
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();
  expect(input).toHaveValue('');
  expect(screen.getByTestId('chat-active-skill')).toHaveTextContent('技能：引用规范');

  await userEvent.click(screen.getByLabelText('移除技能 引用规范'));
  expect(screen.queryByTestId('chat-active-skill')).not.toBeInTheDocument();

  // 直接输入 /技能名 问题：发送时拆出技能名，问题正文单独交给检索；发送后清空输入区标签。
  await userEvent.type(input, '/要点提炼 帮我压缩这篇文');
  await userEvent.click(screen.getByTestId('chat-send'));
  expect(onSend).toHaveBeenCalledWith('帮我压缩这篇文', [outline.id]);
  expect(screen.queryByTestId('chat-active-skill')).not.toBeInTheDocument();
});

test('多个技能可叠加在输入区并一并随消息发送，发送后清空', async () => {
  const outline = services.assistant.skillLibrary.save({ name: '混合要点', content: '列要点' });
  const cite = services.assistant.skillLibrary.save({ name: '混合引用', content: '标引用' });
  const onSend = vi.fn();
  render(<Harness onSend={onSend} />);
  const input = screen.getByLabelText('向知识库提问');

  await userEvent.type(input, '/混合要点');
  await userEvent.keyboard('{Enter}');
  await userEvent.type(input, '/混合引用');
  await userEvent.keyboard('{Enter}');
  expect(screen.getAllByTestId('chat-active-skill')).toHaveLength(2);
  expect(screen.getByLabelText('移除技能 混合引用')).toBeInTheDocument();

  await userEvent.type(input, '写一份分析');
  await userEvent.click(screen.getByTestId('chat-send'));
  expect(onSend).toHaveBeenCalledWith('写一份分析', [outline.id, cite.id]);
  expect(screen.queryByTestId('chat-active-skill')).not.toBeInTheDocument();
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
  await userEvent.keyboard('{ArrowDown}{ArrowUp}{Enter}');
  expect(screen.getByTestId('chat-active-skill')).toHaveTextContent(/技能：(Alpha|Beta)/);

  await userEvent.click(screen.getByLabelText(/移除技能/));
  await userEvent.type(input, '/unknown 原样提问');
  await userEvent.click(screen.getByTestId('chat-send'));
  expect(onSend).toHaveBeenCalledWith('/unknown 原样提问');
});

test('默认技能库含内置「头脑风暴」，输入 / 无匹配回车关闭菜单且不发送', async () => {
  const onSend = vi.fn();
  render(<Harness onSend={onSend} />);
  const input = screen.getByLabelText('向知识库提问');
  await userEvent.type(input, '/');
  expect(await screen.findByTestId('chat-slash-menu')).toHaveTextContent('/头脑风暴');
  await userEvent.type(input, 'zzz');
  expect(await screen.findByText('没有匹配的技能')).toBeInTheDocument();
  await userEvent.keyboard('{Enter}');
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();
  expect(input).toHaveValue('/zzz');
  expect(onSend).not.toHaveBeenCalled();
});

test('右下角手柄按 0.5 倍指针位移慢速调整高度，支持键盘微调与上下限', () => {
  render(<Harness onSend={vi.fn()} />);
  const input = screen.getByLabelText('向知识库提问');
  const handle = screen.getByTestId('chat-composer-resize');
  expect(input).toHaveStyle({ height: '84px' });

  fireEvent.pointerDown(handle, { clientY: 100 });
  fireEvent.pointerMove(window, { clientY: 140 });
  expect(input).toHaveStyle({ height: '104px' });
  fireEvent.pointerUp(window, { clientY: 140 });
  // 松手后继续移动不再生效。
  fireEvent.pointerMove(window, { clientY: 220 });
  expect(input).toHaveStyle({ height: '104px' });

  fireEvent.keyDown(handle, { key: 'ArrowUp' });
  expect(input).toHaveStyle({ height: '96px' });
  fireEvent.keyDown(handle, { key: 'ArrowDown' });
  fireEvent.keyDown(handle, { key: 'a' });
  expect(input).toHaveStyle({ height: '104px' });

  fireEvent.pointerDown(handle, { clientY: 100 });
  fireEvent.pointerMove(window, { clientY: -1000 });
  fireEvent.pointerUp(window, { clientY: -1000 });
  expect(input).toHaveStyle({ height: '56px' });
  fireEvent.pointerDown(handle, { clientY: 100 });
  fireEvent.pointerMove(window, { clientY: 2000 });
  fireEvent.pointerCancel(window);
  expect(input).toHaveStyle({ height: '320px' });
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
