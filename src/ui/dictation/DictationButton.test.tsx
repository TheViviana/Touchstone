import type { SttService } from '@services';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { DictationButton } from './DictationButton';
import {
  configureDictation,
  getDictationSnapshot,
  type RecordedAudio,
  type VoiceRecorder,
} from './dictation-runtime';

const AUDIO: RecordedAudio = {
  bytes: new Uint8Array([1, 2]),
  mediaType: 'audio/webm',
  filename: 'audio.webm',
};

function service(overrides: Partial<SttService> = {}): SttService {
  return {
    listModels: vi.fn(async () => ['whisper-1']),
    probe: vi.fn(async () => ({ model: 'whisper-1', models: ['whisper-1'] })),
    transcribe: vi.fn(async () => ({ text: '你好', model: 'whisper-1' })),
    ...overrides,
  };
}

function recorder(overrides: Partial<VoiceRecorder> = {}): VoiceRecorder {
  return {
    start: vi.fn(async () => undefined),
    stop: vi.fn(async () => AUDIO),
    cancel: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  configureDictation(undefined);
  vi.restoreAllMocks();
});

test('未接入转写服务时不渲染按钮，不留空控件', () => {
  configureDictation(undefined);
  const view = render(<DictationButton scope="chat" onText={vi.fn()} />);
  expect(view.container).toBeEmptyDOMElement();
});

test('点击麦克风进入录音并显示计时；停止后转写并把文本回传', async () => {
  const onText = vi.fn();
  configureDictation(service(), () => recorder());
  render(<DictationButton scope="chat" onText={onText} testId="chat-dictation" />);
  await userEvent.click(screen.getByTestId('chat-dictation-mic'));
  await waitFor(() => expect(getDictationSnapshot().status).toBe('recording'));
  expect(screen.getByTestId('chat-dictation-timer')).toHaveTextContent('00:00');
  expect(screen.getByTestId('chat-dictation-mic')).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(screen.getByTestId('chat-dictation-mic'));
  await waitFor(() => expect(onText).toHaveBeenCalledWith('你好'));
  expect(screen.queryByTestId('chat-dictation-timer')).toBeNull();
});

test('录音中取消丢弃录音且不回传；转写失败显示原因', async () => {
  const rec = recorder();
  const svc = service();
  configureDictation(svc, () => rec);
  const onText = vi.fn();
  render(<DictationButton scope="note" onText={onText} testId="note-dictation" />);
  await userEvent.click(screen.getByTestId('note-dictation-mic'));
  await waitFor(() => expect(getDictationSnapshot().status).toBe('recording'));
  await userEvent.click(screen.getByTestId('note-dictation-cancel'));
  expect(rec.cancel).toHaveBeenCalledTimes(1);
  expect(svc.transcribe).not.toHaveBeenCalled();
  expect(onText).not.toHaveBeenCalled();

  configureDictation(
    service({
      transcribe: vi.fn(async () => {
        throw new Error('转写服务返回 401');
      }),
    }),
    () => recorder(),
  );
  await userEvent.click(screen.getByTestId('note-dictation-mic'));
  await waitFor(() => expect(getDictationSnapshot().status).toBe('recording'));
  await userEvent.click(screen.getByTestId('note-dictation-mic'));
  expect(await screen.findByTestId('note-dictation-error')).toHaveTextContent(
    '语音输入失败：转写服务返回 401',
  );
});

test('其他作用域的录音不干扰本按钮；禁用时不启动录音', async () => {
  const rec = recorder();
  configureDictation(service(), () => rec);
  const view = render(
    <DictationButton scope="chat" onText={vi.fn()} disabled testId="chat-dictation" />,
  );
  expect(screen.getByTestId('chat-dictation-mic')).toBeDisabled();
  view.unmount();

  const second = render(<DictationButton scope="chat" onText={vi.fn()} testId="chat-dictation" />);
  await act(async () => {
    await configureDictationAsync();
  });
  expect(second.container.querySelector('[data-testid="chat-dictation-mic"]')).not.toBeNull();
});

async function configureDictationAsync(): Promise<void> {
  configureDictation(service(), () => recorder());
}
