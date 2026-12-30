import { editorMemoryText } from '@services';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { subscribeOpenSettings } from '../settings/settings-events';
import { AssistantContextBar } from './AssistantContextBar';
import {
  buildExtraPrompt,
  selectedMemoryContext,
  selectedSkillAllowsGeneral,
} from './assistant-context';
import { MarkdownImportButton } from './MarkdownImportButton';
import { readTextFile } from './read-md';
import { useEditorMemory } from './useEditorMemory';
import { WelcomeHeading } from './WelcomeHeading';

const services = createTestServices();
const { memoryStore, profileStore, promptLibrary, skillLibrary } = services.assistant;

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

test('buildExtraPrompt 汇总提示词与技能，空选择返回空串', async () => {
  expect(buildExtraPrompt(services.assistant, 'editor', null, null)).toBe('');
  const prompt = promptLibrary.get('editor')[0]!;
  const skill = skillLibrary.save({ name: '引用规范', content: '保留编号引用' });
  const text = buildExtraPrompt(services.assistant, 'editor', prompt.id, skill.id);
  expect(text).toContain(prompt.content);
  expect(text).toContain('技能「引用规范」');
  expect(text).toContain('保留编号引用');
  expect(buildExtraPrompt(services.assistant, 'editor', 'missing', 'missing')).toBe('');
  const brainstorm = skillLibrary.list().find((item) => item.id === 'builtin-skill-brainstorming')!;
  const stacked = buildExtraPrompt(services.assistant, 'editor', prompt.id, [
    skill.id,
    brainstorm.id,
  ]);
  expect(stacked).toContain('技能「引用规范」');
  expect(stacked).toContain('技能「头脑风暴」');
  expect(selectedSkillAllowsGeneral(services.assistant, [skill.id, brainstorm.id])).toBe(true);
  expect(selectedSkillAllowsGeneral(services.assistant, [skill.id])).toBe(false);
  expect(selectedSkillAllowsGeneral(services.assistant, [])).toBe(false);
  await expect(selectedMemoryContext(services.assistant, 'editor')).resolves.toBe('');
  memoryStore.collect('editor', '长期偏好');
  await expect(selectedMemoryContext(services.assistant, 'editor')).resolves.toContain('长期偏好');
});

test('AssistantContextBar 选择提示词与技能、展开回忆并请求打开设置', async () => {
  const events: string[] = [];
  const off = subscribeOpenSettings((page) => events.push(page));
  const onPrompt = vi.fn();
  const onSkill = vi.fn();
  memoryStore.collect('chat', '我喜欢短答案');
  const skill = skillLibrary.save({ name: '引用规范', content: '引用要编号' });
  const prompts = promptLibrary.get('chat');
  renderWithServices(
    <AssistantContextBar
      scope="chat"
      promptId={null}
      skillId={null}
      onPrompt={onPrompt}
      onSkill={onSkill}
    />,
    services,
  );

  expect(screen.getByTestId('assistant-prompt-select')).toHaveValue('');
  await userEvent.selectOptions(screen.getByTestId('assistant-prompt-select'), prompts[0]!.id);
  expect(onPrompt).toHaveBeenCalledWith(prompts[0]!.id);
  await userEvent.selectOptions(screen.getByTestId('assistant-skill-select'), skill.id);
  expect(onSkill).toHaveBeenCalledWith(skill.id);

  expect(screen.getByTestId('assistant-memory-summary')).toHaveTextContent('回忆 1 条');
  expect(screen.queryByText('我喜欢短答案')).not.toBeInTheDocument();
  await userEvent.click(screen.getByTestId('assistant-memory-summary'));
  expect(await screen.findByText('我喜欢短答案')).toBeInTheDocument();
  expect(screen.getByText('收集')).toBeInTheDocument();

  await userEvent.click(screen.getByTestId('assistant-manage-prompts'));
  expect(events).toEqual(['prompts']);
  off();
});

test('composer 形态隐藏技能下拉，回忆浮窗可点击外部或 Escape 关闭', async () => {
  memoryStore.collect('chat', '有一条回忆');
  renderWithServices(
    <AssistantContextBar
      scope="chat"
      placement="composer"
      showSkill={false}
      promptId={null}
      onPrompt={vi.fn()}
    />,
    services,
  );
  expect(screen.getByTestId('assistant-context-chat')).toHaveClass('assistant-context--composer');
  expect(screen.queryByTestId('assistant-skill-select')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('assistant-memory-summary'));
  expect(screen.getByTestId('assistant-memory-popover')).toHaveTextContent('有一条回忆');
  fireEvent.pointerDown(document.body);
  expect(screen.queryByTestId('assistant-memory-popover')).not.toBeInTheDocument();

  await userEvent.click(screen.getByTestId('assistant-memory-summary'));
  fireEvent.keyDown(document, { key: 'Enter' });
  expect(screen.getByTestId('assistant-memory-popover')).toBeInTheDocument();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByTestId('assistant-memory-popover')).not.toBeInTheDocument();
});

test('AssistantContextBar 空回忆展开给出提示，不存在的选择回退为空', async () => {
  renderWithServices(
    <AssistantContextBar
      scope="editor"
      promptId="missing"
      skillId="missing"
      onPrompt={vi.fn()}
      onSkill={vi.fn()}
    />,
    services,
  );
  expect(screen.getByTestId('assistant-prompt-select')).toHaveValue('');
  expect(screen.getByTestId('assistant-skill-select')).toHaveValue('');
  await userEvent.click(screen.getByTestId('assistant-memory-summary'));
  expect(await screen.findByText(/暂无回忆/)).toBeInTheDocument();
});

test('MarkdownImportButton 读取文件、空文件提示与失败提示', async () => {
  const onImport = vi.fn();
  render(<MarkdownImportButton label="导入 .md" testId="import-md" onImport={onImport} />);
  expect(screen.getByRole('button', { name: '导入 .md' })).toHaveClass('md-import__button');
  const input = screen.getByTestId('import-md');
  const good = new File(['# 标题\n正文'], 'note.md', { type: 'text/markdown' });
  fireEvent.change(input, { target: { files: [good] } });
  await waitFor(() => expect(onImport).toHaveBeenCalledWith('note.md', '# 标题\n正文'));

  const empty = new File(['   '], 'empty.md', { type: 'text/markdown' });
  fireEvent.change(input, { target: { files: [empty] } });
  expect(await screen.findByRole('alert')).toHaveTextContent('文件内容为空');

  const bad = { name: 'bad.md', text: () => Promise.reject(new Error('boom')) } as unknown as File;
  fireEvent.change(input, { target: { files: [bad] } });
  expect(await screen.findByRole('alert')).toHaveTextContent('读取文件失败，请重试');
  fireEvent.change(input, { target: { files: [] } });
  expect(onImport).toHaveBeenCalledTimes(1);
});

test('readTextFile 在没有 text() 时使用 FileReader', async () => {
  class FakeReader {
    result: string | null = null;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    readAsText() {
      this.result = '来自 FileReader';
      this.onload?.();
    }
  }
  vi.stubGlobal('FileReader', FakeReader);
  const legacy = { name: 'legacy.md' } as unknown as File;
  expect(await readTextFile(legacy)).toBe('来自 FileReader');
  vi.unstubAllGlobals();

  class BadReader {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    readAsText() {
      this.onerror?.();
    }
  }
  vi.stubGlobal('FileReader', BadReader);
  await expect(readTextFile(legacy)).rejects.toThrow('读取文件失败');
  vi.unstubAllGlobals();
});

test('WelcomeHeading 随个人资料即时更新，名字留空自动省略', () => {
  renderWithServices(<WelcomeHeading />, services);
  expect(screen.getByTestId('welcome-greeting')).toHaveTextContent('你好，今天想整理什么？');
  act(() => {
    profileStore.save({ name: 'TheViviana', greeting: '你好，{{name}}，欢迎回来' });
  });
  expect(screen.getByTestId('welcome-greeting')).toHaveTextContent('你好，TheViviana，欢迎回来');
});

test('useEditorMemory 自动写入并更新笔记回忆', () => {
  function Harness({ body }: { body: string }) {
    useEditorMemory('note-1', '世界人权宣言', body, ['人权']);
    return null;
  }
  const { rerender } = renderWithServices(<Harness body="" />, services);
  expect(memoryStore.get('editor')).toEqual([]);
  rerender(<Harness body={'# 序言\n\n人生而自由。'} />);
  expect(memoryStore.get('editor')[0]).toMatchObject({
    source: 'auto',
    text: editorMemoryText({
      title: '世界人权宣言',
      body: '# 序言\n\n人生而自由。',
      tags: ['人权'],
    }),
  });
  rerender(<Harness body={'# 序言\n\n更新后的正文。'} />);
  expect(memoryStore.get('editor')[0]?.text).toContain('更新后的正文。');
});
