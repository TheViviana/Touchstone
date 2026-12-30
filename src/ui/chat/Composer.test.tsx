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
  // 选中一个技能后斜杠菜单自动收起；输入框内为行内技能 token。
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();
  expect(input).not.toHaveTextContent('/引用');
  expect(screen.getByTestId('chat-active-skill')).toHaveTextContent('引用规范');

  // 技能 token 像普通字符一样用 Backspace 删除（无需 × 按钮）。
  await userEvent.keyboard('{Backspace}');
  expect(screen.queryByTestId('chat-active-skill')).not.toBeInTheDocument();
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();

  // 直接输入 /技能名 问题：发送时拆出技能名，问题正文单独交给检索；发送后清空输入区。
  await userEvent.type(input, '/要点提炼 帮我压缩这篇文');
  await userEvent.click(screen.getByTestId('chat-send'));
  expect(onSend).toHaveBeenCalledWith('帮我压缩这篇文', [outline.id]);
  expect(screen.queryByTestId('chat-active-skill')).not.toBeInTheDocument();
  expect(input.textContent).toBe('');
});

test('多个技能可叠加在输入区并一并随消息发送，发送后清空', async () => {
  const outline = services.assistant.skillLibrary.save({ name: '混合要点', content: '列要点' });
  const cite = services.assistant.skillLibrary.save({ name: '混合引用', content: '标引用' });
  const onSend = vi.fn();
  render(<Harness onSend={onSend} />);
  const input = screen.getByLabelText('向知识库提问');

  await userEvent.type(input, '/混合要点');
  await userEvent.keyboard('{Enter}');
  // 选中后菜单自动收起；再次输入 `/` 可继续叠加另一个技能。
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();
  await userEvent.type(input, '/混合引用');
  expect(screen.getByTestId('chat-slash-menu')).toBeVisible();
  await userEvent.keyboard('{Enter}');
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();
  expect(screen.getAllByTestId('chat-active-skill')).toHaveLength(2);

  await userEvent.keyboard('{Escape}');
  await userEvent.type(input, '写一份分析');
  await userEvent.click(screen.getByTestId('chat-send'));
  expect(onSend).toHaveBeenCalledWith('写一份分析', [outline.id, cite.id]);
  expect(screen.queryByTestId('chat-active-skill')).not.toBeInTheDocument();
});

test('技能 token 与文本自然混排：可 Backspace 删除且换行不受影响', async () => {
  const outline = services.assistant.skillLibrary.save({ name: '混排技能', content: '整理' });
  const onSend = vi.fn();
  render(<Harness onSend={onSend} />);
  const input = screen.getByLabelText('向知识库提问');

  await userEvent.type(input, '前文');
  await userEvent.type(input, '/混排技能');
  await userEvent.keyboard('{Enter}');
  await userEvent.keyboard('{Escape}');
  await userEvent.type(input, '中段');
  await userEvent.keyboard('{Shift>}{Enter}{/Shift}');
  await userEvent.type(input, '第二行');
  // token 混排在文本中，不改变文本内容与换行（软换行为 <br>）；技能名称不计入提问正文。
  expect(screen.getByTestId('chat-active-skill')).toHaveTextContent('混排技能');
  expect(input.textContent).toContain('前文');
  expect(input.textContent).toContain('中段');
  expect(input.querySelectorAll('br:not([data-editor-fill])')).toHaveLength(1);
  expect(input.textContent).toContain('第二行');

  // 光标移到文本末尾可正常换行；换行后 `第二行` 仍在下一行。
  expect(input.querySelectorAll('[data-testid="chat-active-skill"]')).toHaveLength(1);

  // 光标紧跟 token 时 Backspace 删除整个 token，不影响周围文本与换行。
  const token = screen.getByTestId('chat-active-skill');
  const range = document.createRange();
  range.setStartAfter(token);
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  await userEvent.keyboard('{Backspace}');
  expect(screen.queryByTestId('chat-active-skill')).not.toBeInTheDocument();
  expect(input.textContent).toContain('前文');
  expect(input.querySelectorAll('br:not([data-editor-fill])')).toHaveLength(1);
  expect(input.textContent).toContain('第二行');

  await userEvent.type(input, '/混排技能');
  await userEvent.keyboard('{Enter}');
  await userEvent.keyboard('{Escape}');
  await userEvent.click(screen.getByTestId('chat-send'));
  expect(onSend).toHaveBeenCalledWith('前文中段\n第二行', [outline.id]);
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
  expect(screen.getByTestId('chat-active-skill')).toHaveTextContent(/Alpha|Beta/);

  await userEvent.keyboard('{Escape}{Backspace}');
  expect(screen.queryByTestId('chat-active-skill')).not.toBeInTheDocument();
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
  expect(input.textContent).toBe('/zzz');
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
    await vi.waitFor(() => expect(input.textContent).toBe('已有问题 语音补全'));
  } finally {
    configureDictation(undefined);
  }
});

test('粘贴纯文本进入编辑器，空粘贴不改变内容', async () => {
  const onSend = vi.fn();
  render(<Harness onSend={onSend} />);
  const input = screen.getByLabelText('向知识库提问');
  await userEvent.click(input);
  await userEvent.paste('粘贴内容 /');
  expect(input.textContent).toContain('粘贴内容 /');
  expect(screen.getByTestId('chat-slash-menu')).toBeVisible();
  await userEvent.keyboard('{Escape}');
  fireEvent.paste(input, { clipboardData: { getData: () => '' } });
  expect(input.textContent).toContain('粘贴内容 /');
});

test('斜杠选中技能后菜单自动关闭，再按 Enter 发送带技能的问题', async () => {
  const cite = services.assistant.skillLibrary.save({ name: '引用规范', content: '标注引用' });
  const onSend = vi.fn();
  render(<Harness onSend={onSend} />);
  const input = screen.getByLabelText('向知识库提问');
  await userEvent.type(input, '请帮我/引用规范');
  await userEvent.keyboard('{Enter}');
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();
  expect(screen.getByTestId('chat-active-skill')).toHaveTextContent('引用规范');
  await userEvent.keyboard('{Enter}');
  expect(onSend).toHaveBeenCalledWith('请帮我', [cite.id]);
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();
  expect(screen.queryByTestId('chat-active-skill')).not.toBeInTheDocument();
});

test('斜杠菜单点击空白处或按 Esc 关闭，点击输入框内不关闭', async () => {
  const onSend = vi.fn();
  render(<Harness onSend={onSend} />);
  const input = screen.getByLabelText('向知识库提问');
  await userEvent.type(input, '/');
  expect(screen.getByTestId('chat-slash-menu')).toBeVisible();
  fireEvent.pointerDown(input);
  expect(screen.getByTestId('chat-slash-menu')).toBeVisible();
  fireEvent.pointerDown(document.body);
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();

  await userEvent.type(input, '/');
  expect(screen.getByTestId('chat-slash-menu')).toBeVisible();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();
});

test('只有技能名没有提问正文时不能作为技能发送', async () => {
  services.assistant.skillLibrary.save({ name: '要点提炼', content: '列要点' });
  const onSend = vi.fn();
  render(<Harness onSend={onSend} />);
  const input = screen.getByLabelText('向知识库提问');
  await userEvent.type(input, '/要点提炼 ');
  expect(screen.queryByTestId('chat-slash-menu')).not.toBeInTheDocument();
  await userEvent.click(screen.getByTestId('chat-send'));
  expect(onSend).toHaveBeenCalledWith('/要点提炼');
});

test('外部 skillIds 增删同步为输入框行内 token，未知技能被忽略', async () => {
  const cite = services.assistant.skillLibrary.save({ name: '引用规范', content: '标注引用' });
  const onSend = vi.fn();
  const onSkillChange = vi.fn();
  const { rerender } = render(
    <Composer
      disabled={false}
      onSend={onSend}
      skillIds={[cite.id, 'missing-skill']}
      onSkillChange={onSkillChange}
      toolbar={<span />}
      controls={<span />}
    />,
  );
  expect(screen.getAllByTestId('chat-active-skill')).toHaveLength(1);
  rerender(
    <Composer
      disabled={false}
      onSend={onSend}
      skillIds={[]}
      onSkillChange={onSkillChange}
      toolbar={<span />}
      controls={<span />}
    />,
  );
  expect(screen.queryByTestId('chat-active-skill')).not.toBeInTheDocument();
});

test('WebKit 选区落在技能 token 内部时，mouseUp 与 keyDown 会把光标移出 token 以便继续输入', async () => {
  const cite = services.assistant.skillLibrary.save({ name: '光标技能', content: '测试' });
  const onSkillChange = vi.fn();
  render(
    <Composer
      disabled={false}
      onSend={vi.fn()}
      skillIds={[cite.id]}
      onSkillChange={onSkillChange}
      toolbar={<span />}
      controls={<span />}
    />,
  );
  const input = screen.getByLabelText('向知识库提问');
  const token = screen.getByTestId('chat-active-skill');
  const label = token.querySelector('.chat-composer__skill-label')!.firstChild!;
  const selectInsideToken = () => {
    const range = document.createRange();
    range.setStart(label, 1);
    range.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };

  selectInsideToken();
  fireEvent.mouseUp(input);
  expect(window.getSelection()?.anchorNode).not.toBe(label);
  expect(token.contains(window.getSelection()?.anchorNode ?? null)).toBe(false);
  expect(window.getSelection()?.anchorNode?.nodeType).toBe(Node.TEXT_NODE);

  selectInsideToken();
  fireEvent.keyDown(input, { key: 'a' });
  expect(window.getSelection()?.anchorNode).not.toBe(label);
  expect(token.contains(window.getSelection()?.anchorNode ?? null)).toBe(false);
  expect(window.getSelection()?.anchorNode?.nodeType).toBe(Node.TEXT_NODE);
});

test('输入法组合期间不拦截 Enter', async () => {
  const onSend = vi.fn();
  render(<Harness onSend={onSend} />);
  const input = screen.getByLabelText('向知识库提问');
  await userEvent.type(input, '提问');
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
  expect(onSend).not.toHaveBeenCalled();
  expect(input.querySelectorAll('br')).toHaveLength(0);
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
  expect(onSend).not.toHaveBeenCalled();
  expect(input.querySelectorAll('br')).toHaveLength(0);
});

test('Delete 可删除相邻技能 token 且保留周围文字', async () => {
  services.assistant.skillLibrary.save({ name: '删除测试', content: '测试' });
  const onSend = vi.fn();
  render(<Harness onSend={onSend} />);
  const input = screen.getByLabelText('向知识库提问');
  await userEvent.type(input, '提问');
  await userEvent.type(input, '/删除');
  await userEvent.keyboard('{Enter}{Escape}');
  expect(screen.getByTestId('chat-active-skill')).toHaveTextContent('删除测试');
  const token = screen.getByTestId('chat-active-skill');
  const range = document.createRange();
  range.setStartBefore(token);
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  await userEvent.keyboard('{Delete}');
  expect(screen.queryByTestId('chat-active-skill')).not.toBeInTheDocument();
  expect(input.textContent).toContain('提问');
});
