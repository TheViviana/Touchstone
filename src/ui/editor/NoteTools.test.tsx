import type { ImageService, SpeechService, WorkspaceStore } from '@services';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { configureSpeech, getSpeechSnapshot, resetSpeechPlayer } from '../speech/speech-runtime';
import { insertMarkdownAtCursor, selectedTextForSpeech } from './active-editor';
import { NoteTools } from './NoteTools';

vi.mock('./active-editor', () => ({
  insertMarkdownAtCursor: vi.fn(),
  selectedTextForSpeech: vi.fn(),
}));

const insertMock = vi.mocked(insertMarkdownAtCursor);
const selectedMock = vi.mocked(selectedTextForSpeech);

function store(active: { id: string; title: string; body: string } | null) {
  const snapshot = { active };
  const updateBody = vi.fn();
  const updateTitle = vi.fn();
  return {
    store: {
      subscribe: () => () => undefined,
      getSnapshot: () => snapshot,
      updateBody,
      updateTitle,
    } as unknown as WorkspaceStore,
    updateBody,
    updateTitle,
  };
}

function speechService(overrides: Partial<SpeechService> = {}): SpeechService {
  return {
    listModels: vi.fn(async () => ['tts-1']),
    probe: vi.fn(async () => ({ model: 'tts-1', models: ['tts-1'] })),
    synthesize: vi.fn(async () => ({
      bytes: new Uint8Array([1]),
      mediaType: 'audio/mpeg',
      format: 'mp3',
    })),
    ...overrides,
  };
}

function fakeImage(overrides: Partial<ImageService> = {}): ImageService {
  return {
    listModels: vi.fn(async () => ['dall-e-3']),
    probe: vi.fn(async () => ({ model: 'dall-e-3', models: ['dall-e-3'] })),
    defaults: vi.fn(async () => ({ size: '1024x1024', count: 1, sizes: ['1024x1024'] })),
    generate: vi.fn(async () => ({
      model: 'dall-e-3',
      images: [
        { id: 'img-1', bytes: new Uint8Array([1, 2]), mediaType: 'image/png', extension: 'png' },
      ],
    })),
    save: vi.fn(async () => 'attachments/a.png'),
    markdown: vi.fn((path: string, alt: string) => `![${alt}](${path})`),
    ...overrides,
  };
}

afterEach(async () => {
  const { configureDictation } = await import('../dictation/dictation-runtime');
  configureDictation(undefined);
  configureSpeech(undefined, { play: vi.fn(async () => undefined), stop: vi.fn() });
  resetSpeechPlayer();
  vi.clearAllMocks();
});

test('没有活动笔记时不渲染工具栏', () => {
  const { store: s } = store(null);
  const view = render(<NoteTools store={s} image={fakeImage()} />);
  expect(view.container).toBeEmptyDOMElement();
});

test('未接入图像服务时不显示「生成配图」；接入后展开面板，确认后走编辑器插入', async () => {
  const { store: s, updateBody } = store({ id: 'n1', title: '标题', body: '正文内容' });
  const view = render(<NoteTools store={s} />);
  expect(screen.queryByTestId('note-image-gen')).toBeNull();
  view.unmount();

  insertMock.mockReturnValue(true);
  const image = fakeImage();
  render(<NoteTools store={s} image={image} onNotice={vi.fn()} />);
  await userEvent.click(screen.getByTestId('note-image-gen'));
  expect(screen.getByTestId('image-gen-panel')).toBeInTheDocument();
  await userEvent.type(screen.getByTestId('image-gen-prompt'), '一只猫');
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  await userEvent.click(await screen.findByTestId('image-gen-confirm'));
  expect(image.markdown).toHaveBeenCalledWith('attachments/a.png', '一只猫');
  expect(insertMock).toHaveBeenCalledWith('![一只猫](attachments/a.png)');
  expect(updateBody).not.toHaveBeenCalled();
  await userEvent.click(screen.getByTestId('note-image-gen'));
  expect(screen.getByTestId('image-gen-panel')).toBeInTheDocument();
  await userEvent.click(screen.getByTestId('note-image-gen'));
  expect(screen.queryByTestId('image-gen-panel')).toBeNull();
});

test('阅读视图（无编辑器）确认配图后追加到正文末尾并提示；空正文直接写入', async () => {
  insertMock.mockReturnValue(false);
  const { store: s, updateBody } = store({ id: 'n1', title: '标题', body: '已有正文  \n' });
  const onNotice = vi.fn();
  const first = render(<NoteTools store={s} image={fakeImage()} onNotice={onNotice} />);
  await userEvent.click(screen.getByTestId('note-image-gen'));
  await userEvent.type(screen.getByTestId('image-gen-prompt'), '猫');
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  await userEvent.click(await screen.findByTestId('image-gen-confirm'));
  expect(updateBody).toHaveBeenCalledWith('已有正文\n\n![猫](attachments/a.png)\n');
  expect(onNotice).toHaveBeenCalledWith('当前为阅读视图，已把配图追加到文末');
  await userEvent.click(screen.getByTestId('note-image-gen'));
  expect(updateBody).toHaveBeenCalledTimes(1);
  first.unmount();

  const { store: empty, updateBody: updateEmpty } = store({ id: 'n2', title: '空', body: '' });
  const view = render(<NoteTools store={empty} image={fakeImage()} onNotice={vi.fn()} />);
  await userEvent.click(screen.getByTestId('note-image-gen'));
  await userEvent.type(screen.getByTestId('image-gen-prompt'), '猫');
  await userEvent.click(screen.getByTestId('image-gen-generate'));
  await userEvent.click(await screen.findByTestId('image-gen-confirm'));
  expect(updateEmpty).toHaveBeenCalledWith('![猫](attachments/a.png)\n');
  view.unmount();
});

test('朗读全文：合成中显示状态与「停止朗读」，再次点击停止；空正文禁用', async () => {
  let resolveSynth: (value: {
    bytes: Uint8Array;
    mediaType: string;
    format: string;
  }) => void = () => undefined;
  const synth = new Promise<{ bytes: Uint8Array; mediaType: string; format: string }>((resolve) => {
    resolveSynth = resolve;
  });
  const svc = speechService({ synthesize: vi.fn(() => synth) });
  const player = { play: vi.fn(async () => undefined), stop: vi.fn() };
  configureSpeech(svc, player);
  const { store: s } = store({ id: 'n1', title: '标题', body: '全文内容' });
  render(<NoteTools store={s} />);
  expect(screen.getByTestId('note-speak-stop')).toBeDisabled();
  await userEvent.click(screen.getByTestId('note-speak-full'));
  expect(screen.getByTestId('note-speak-full')).toHaveTextContent('停止朗读');
  expect(screen.getByTestId('note-speech-status')).toHaveTextContent('正在合成语音…');
  expect(svc.synthesize).toHaveBeenCalledWith({
    text: '全文内容',
    signal: expect.any(AbortSignal),
  });
  await userEvent.click(screen.getByTestId('note-speak-stop'));
  expect(getSpeechSnapshot().status).toBe('idle');
  expect(screen.getByTestId('note-speak-full')).toHaveTextContent('朗读全文');
  resolveSynth({ bytes: new Uint8Array([1]), mediaType: 'audio/mpeg', format: 'mp3' });
  await Promise.resolve();

  const { store: empty } = store({ id: 'n2', title: '空', body: '   ' });
  const view = render(<NoteTools store={empty} />);
  expect(view.getAllByTestId('note-speak-full')[1]).toBeDisabled();
});

test('朗读全文完成后回到空闲；成功路径与状态文本', async () => {
  configureSpeech(speechService(), { play: vi.fn(async () => undefined), stop: vi.fn() });
  const { store: s } = store({ id: 'n1', title: '标题', body: '短文。' });
  render(<NoteTools store={s} />);
  await userEvent.click(screen.getByTestId('note-speak-full'));
  await waitFor(() => expect(getSpeechSnapshot().status).toBe('idle'));
  expect(screen.queryByTestId('note-speech-status')).toBeNull();
});

test('朗读选中：无选区给出提示，有选区提交选中文本；失败状态可见', async () => {
  selectedMock.mockReturnValue('   ');
  const svc = speechService();
  configureSpeech(svc, { play: vi.fn(async () => undefined), stop: vi.fn() });
  const onNotice = vi.fn();
  const { store: s } = store({ id: 'n1', title: '标题', body: '全文' });
  render(<NoteTools store={s} onNotice={onNotice} />);
  await userEvent.click(screen.getByTestId('note-speak-selection'));
  expect(onNotice).toHaveBeenCalledWith('请先在正文中选中要朗读的文字');
  expect(svc.synthesize).not.toHaveBeenCalled();

  selectedMock.mockReturnValue('选中的句子');
  await userEvent.click(screen.getByTestId('note-speak-selection'));
  await waitFor(() => expect(svc.synthesize).toHaveBeenCalled());
  expect(svc.synthesize).toHaveBeenCalledWith({
    text: '选中的句子',
    signal: expect.any(AbortSignal),
  });
  await waitFor(() => expect(getSpeechSnapshot().status).toBe('idle'));

  configureSpeech(
    speechService({
      synthesize: vi.fn(async () => {
        throw new Error('语音合成服务返回 507');
      }),
    }),
    { play: vi.fn(async () => undefined), stop: vi.fn() },
  );
  await userEvent.click(screen.getByTestId('note-speak-selection'));
  expect(await screen.findByTestId('note-speech-status')).toHaveTextContent(
    '朗读失败：语音合成服务返回 507',
  );
});

test('切换笔记时组件卸载会停止朗读', async () => {
  const svc = speechService({
    synthesize: vi.fn<SpeechService['synthesize']>(() => new Promise<never>(() => undefined)),
  });
  configureSpeech(svc, { play: vi.fn(async () => undefined), stop: vi.fn() });
  const { store: s } = store({ id: 'n1', title: '标题', body: '全文' });
  const view = render(<NoteTools store={s} />);
  await userEvent.click(screen.getByTestId('note-speak-full'));
  expect(getSpeechSnapshot().scope).toBe('note');
  view.unmount();
  expect(getSpeechSnapshot().status).toBe('idle');
});

test('语音输入：有编辑器时在光标处插入转写文本；阅读视图追加到文末并提示', async () => {
  const { configureDictation } = await import('../dictation/dictation-runtime');
  configureDictation(
    {
      listModels: vi.fn(async () => ['whisper-1']),
      probe: vi.fn(async () => ({ model: 'whisper-1', models: ['whisper-1'] })),
      transcribe: vi.fn(async () => ({ text: '转写文本', model: 'whisper-1' })),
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
    insertMock.mockReturnValue(true);
    const { store: s } = store({ id: 'n1', title: '标题', body: '正文' });
    const first = render(<NoteTools store={s} onNotice={vi.fn()} />);
    await userEvent.click(screen.getByTestId('note-dictation-mic'));
    await screen.findByTestId('note-dictation-timer');
    await userEvent.click(screen.getByTestId('note-dictation-mic'));
    await waitFor(() => expect(insertMock).toHaveBeenCalledWith('转写文本'));
    first.unmount();

    insertMock.mockReturnValue(false);
    const onNotice = vi.fn();
    const { store: reading, updateBody } = store({
      id: 'n2',
      title: '阅读',
      body: '已有正文  \n',
    });
    const second = render(<NoteTools store={reading} onNotice={onNotice} />);
    await userEvent.click(screen.getByTestId('note-dictation-mic'));
    await screen.findByTestId('note-dictation-timer');
    await userEvent.click(screen.getByTestId('note-dictation-mic'));
    await waitFor(() => expect(updateBody).toHaveBeenCalledWith('已有正文\n\n转写文本\n'));
    expect(onNotice).toHaveBeenCalledWith('当前为阅读视图，已将语音转写追加到文末');
    second.unmount();
  } finally {
    configureDictation(undefined);
  }
});
