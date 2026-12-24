import type { ChatMessage, SpeechService } from '@services';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { configureSpeech, getSpeechSnapshot, resetSpeechPlayer } from '../speech/speech-runtime';
import { MessageActions } from './Composer';

function service(overrides: Partial<SpeechService> = {}): SpeechService {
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

const done: ChatMessage = {
  id: 'a1',
  role: 'assistant',
  text: '回答正文 <invoke name="x">工具参数</invoke> 结束',
  question: '问题',
  status: 'done',
  at: '2026-12-25T00:00:00.000Z',
};

function actions(message: ChatMessage, streaming = false) {
  return (
    <MessageActions
      message={message}
      streaming={streaming}
      onStop={vi.fn()}
      onRegenerate={vi.fn()}
      onCopy={vi.fn()}
      onCollectMemory={vi.fn()}
    />
  );
}

afterEach(() => {
  configureSpeech(undefined, { play: vi.fn(async () => undefined), stop: vi.fn() });
  resetSpeechPlayer();
  vi.clearAllMocks();
});

test('助手完成消息可朗读：只读清理协议 XML 后的正文，再次点击停止', async () => {
  let resolveSynth: (value: {
    bytes: Uint8Array;
    mediaType: string;
    format: string;
  }) => void = () => undefined;
  const synth = new Promise<{ bytes: Uint8Array; mediaType: string; format: string }>((resolve) => {
    resolveSynth = resolve;
  });
  const synthesize = vi.fn<SpeechService['synthesize']>(() => synth);
  const svc = service({ synthesize });
  const player = { play: vi.fn(async () => undefined), stop: vi.fn() };
  configureSpeech(svc, player);
  render(actions(done));
  await userEvent.click(screen.getByTestId('chat-speak'));
  const spoken = (synthesize.mock.calls[0]![0] as { text: string }).text;
  expect(spoken).toContain('回答正文');
  expect(spoken).toContain('结束');
  expect(spoken).not.toContain('工具参数');
  expect(spoken).not.toContain('<invoke');
  expect(screen.getByTestId('chat-speak')).toHaveTextContent('停止朗读');
  expect(screen.getByTestId('chat-speech-status')).toHaveTextContent('正在合成语音…');
  await userEvent.click(screen.getByTestId('chat-speak'));
  expect(screen.getByTestId('chat-speak')).toHaveTextContent('朗读');
  expect(getSpeechSnapshot().status).toBe('idle');
  resolveSynth({ bytes: new Uint8Array([1]), mediaType: 'audio/mpeg', format: 'mp3' });
});

test('朗读完成回到朗读按钮；失败展示原因；用户消息不渲染操作区', async () => {
  configureSpeech(service(), { play: vi.fn(async () => undefined), stop: vi.fn() });
  const view = render(actions(done));
  await userEvent.click(screen.getByTestId('chat-speak'));
  await waitFor(() => expect(getSpeechSnapshot().status).toBe('idle'));
  expect(screen.getByTestId('chat-speak')).toHaveTextContent('朗读');
  view.unmount();

  configureSpeech(
    service({
      synthesize: vi.fn(async () => {
        throw new Error('语音合成服务返回 429');
      }),
    }),
    { play: vi.fn(async () => undefined), stop: vi.fn() },
  );
  render(actions(done));
  await userEvent.click(screen.getByTestId('chat-speak'));
  expect(await screen.findByTestId('chat-speech-status')).toHaveTextContent(
    '朗读失败：语音合成服务返回 429',
  );

  const userMessage: ChatMessage = { ...done, id: 'u1', role: 'user', text: '问题' };
  const userView = render(actions(userMessage));
  expect(userView.container).toBeEmptyDOMElement();
});

test('流式中的空回答禁用朗读；未接入语音服务时点击给出明确错误', async () => {
  configureSpeech(undefined, { play: vi.fn(async () => undefined), stop: vi.fn() });
  const empty: ChatMessage = { ...done, id: 'a2', text: '   ', question: '问题' };
  render(actions(empty));
  expect(screen.getByTestId('chat-speak')).toBeDisabled();

  const view = render(actions({ ...done, id: 'a3' }));
  const buttons = view.getAllByTestId('chat-speak');
  await userEvent.click(buttons[buttons.length - 1]!);
  expect(await screen.findByTestId('chat-speech-status')).toHaveTextContent('语音服务未接入');
});
