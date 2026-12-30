import type { SttService } from '@services';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { DictationButton } from './DictationButton';
import {
  configureDictation,
  getDictationSnapshot,
  startDictation,
  stopDictation,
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
    transcribe: vi.fn(async () => ({ text: 'hello', model: 'whisper-1' })),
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

function englishServices() {
  const services = createTestServices();
  services.locale.set('en');
  return services;
}

afterEach(() => {
  configureDictation(undefined);
  window.localStorage.clear();
  delete document.documentElement.dataset.locale;
  document.documentElement.lang = '';
  vi.restoreAllMocks();
});

test('英文：菜单按钮文案、录音中状态与转写中状态为英文', async () => {
  let resolveTranscribe: (value: { text: string; model: string }) => void = () => undefined;
  const pending = new Promise<{ text: string; model: string }>((resolve) => {
    resolveTranscribe = resolve;
  });
  configureDictation(service({ transcribe: vi.fn(() => pending) }), () => recorder());
  renderWithServices(
    <DictationButton scope="note" variant="menu" onText={vi.fn()} testId="note-dictation" />,
    englishServices(),
  );
  const mic = screen.getByTestId('note-dictation-mic');
  expect(mic).toHaveTextContent('Speech transcription');
  expect(mic).toHaveAttribute('aria-label', 'Voice input');
  expect(mic).toHaveAttribute(
    'title',
    'Voice input: click to start recording, then click stop and transcribe',
  );

  await userEvent.click(mic);
  await waitFor(() => expect(getDictationSnapshot().status).toBe('recording'));
  const recording = screen.getByTestId('note-dictation-mic');
  expect(recording).toHaveTextContent('Stop and transcribe');
  expect(recording).toHaveAttribute('title', 'Recording 00:00; click to stop and transcribe');
  expect(screen.getByTestId('note-dictation-cancel')).toHaveTextContent('Cancel recording');

  await userEvent.click(recording);
  expect(await screen.findByTestId('note-dictation-status')).toHaveTextContent('Transcribing…');
  expect(screen.getByTestId('note-dictation-cancel')).toHaveTextContent('Cancel');
  resolveTranscribe({ text: 'hello', model: 'whisper-1' });
});

test('英文：麦克风权限被拒绝时错误主文案与权限提示为英文', async () => {
  configureDictation(service(), () =>
    recorder({
      start: vi.fn(async () => {
        throw Object.assign(new Error(''), { name: 'NotAllowedError' });
      }),
    }),
  );
  renderWithServices(
    <DictationButton scope="note" onText={vi.fn()} testId="note-dictation" />,
    englishServices(),
  );
  await userEvent.click(screen.getByTestId('note-dictation-mic'));
  const alert = await screen.findByTestId('note-dictation-error');
  expect(alert.querySelector('.error-banner__text')).toHaveTextContent('Speech input failed');
  expect(alert).toHaveTextContent('Microphone permission denied');
  expect(alert).toHaveTextContent('Details');
});

test('英文：直接开始录音时权限提示与转写状态为英文，不传 locale 的既有调用仍是简体', async () => {
  configureDictation(service(), () => recorder());
  document.documentElement.dataset.locale = 'en';
  const started = startDictation('note');
  expect(getDictationSnapshot().message).toBe('Requesting microphone permission…');
  await started;
  expect(getDictationSnapshot().message).toBe('Recording…');
  stopDictation();
  await waitFor(() => expect(getDictationSnapshot().status).toBe('idle'));

  delete document.documentElement.dataset.locale;
  configureDictation(service(), () =>
    recorder({
      start: vi.fn(async () => {
        throw Object.assign(new Error(''), { name: 'NotAllowedError' });
      }),
    }),
  );
  await startDictation('note');
  expect(getDictationSnapshot().error).toContain('麦克风权限被拒绝');
});
