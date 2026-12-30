import type { ImageService, SpeechService, SttService } from '@services';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { CONFIG, fakeSettings } from '../../test/settings-button-helpers';
import { renderWithServices } from '../../test/render';
import { createTestServices } from '../../test/services';
import { configureSpeech } from '../speech/speech-runtime';
import { ImagePanel } from './ImagePanel';
import { PromptVariablesCard } from './PromptVariablesCard';
import { RoutingPanel } from './RoutingPanel';
import { SpeechPanel } from './SpeechPanel';
import type { ConfigFormState } from './useConfigForm';

const services = createTestServices();
const render = (ui: ReactElement) => renderWithServices(ui, services);

const VALUES = { ...CONFIG } as NonNullable<ConfigFormState['values']>;

function form(overrides: Partial<ConfigFormState> = {}): ConfigFormState {
  return {
    values: VALUES,
    loading: false,
    saving: false,
    error: '',
    message: '',
    reload: vi.fn(),
    update: vi.fn(),
    save: vi.fn(async () => VALUES),
    ...overrides,
  } as ConfigFormState;
}

function fakeImage(overrides: Partial<ImageService> = {}): ImageService {
  return {
    listModels: vi.fn(async () => ['llm-a', 'dall-e-3', 'gpt-image-1']),
    probe: vi.fn(async () => ({ model: 'dall-e-3', models: ['dall-e-3'] })),
    defaults: vi.fn(async () => ({ size: '1024x1024', count: 1, sizes: ['1024x1024'] })),
    generate: vi.fn(),
    save: vi.fn(async () => 'attachments/a.png'),
    markdown: vi.fn((path: string, alt: string) => `![${alt}](${path})`),
    ...overrides,
  };
}

function fakeSpeech(overrides: Partial<SpeechService> = {}): SpeechService {
  return {
    listModels: vi.fn(async () => ['llm-a', 'tts-1', 'kokoro']),
    probe: vi.fn(async () => ({ model: 'tts-1', models: ['tts-1'] })),
    synthesize: vi.fn(async () => ({
      bytes: new Uint8Array([1, 2]),
      mediaType: 'audio/mpeg',
      format: 'mp3',
    })),
    ...overrides,
  };
}

function fakeStt(overrides: Partial<SttService> = {}): SttService {
  return {
    listModels: vi.fn(async () => ['llm-a', 'whisper-1', 'tts-1']),
    probe: vi.fn(async () => ({ model: 'whisper-1', models: ['whisper-1'] })),
    transcribe: vi.fn(async () => ({ text: '你好', model: 'whisper-1' })),
    ...overrides,
  };
}

afterEach(() => {
  window.localStorage.clear();
  configureSpeech(undefined);
  vi.restoreAllMocks();
});

test('ImagePanel：自动发现图像模型、连接检测、重新检测与保存', async () => {
  const image = fakeImage();
  const settings = fakeSettings();
  const update = vi.fn();
  render(<ImagePanel settings={settings} image={image} config={form({ update })} />);
  expect(await screen.findByText(/已发现 2 个图像模型（共 3 个模型）/)).toBeInTheDocument();
  await userEvent.click(screen.getByTestId('image-probe'));
  expect(await screen.findByTestId('image-probe-result')).toHaveTextContent(
    '连接正常，将使用模型：dall-e-3',
  );
  await userEvent.click(screen.getByTestId('image-redetect'));
  await waitFor(() => expect(image.listModels).toHaveBeenCalledTimes(2));

  fireEvent.change(screen.getByTestId('image-url'), { target: { value: 'http://127.0.0.1:9000' } });
  expect(update).toHaveBeenCalledWith({ imageUrl: 'http://127.0.0.1:9000' });
  fireEvent.change(screen.getByTestId('image-model'), { target: { value: 'gpt-image-1' } });
  expect(update).toHaveBeenCalledWith({ imageModel: 'gpt-image-1' });
  fireEvent.change(screen.getByTestId('image-size'), { target: { value: '512x512' } });
  expect(update).toHaveBeenCalledWith({ imageSize: '512x512' });
  fireEvent.change(screen.getByTestId('image-count'), { target: { value: '3' } });
  expect(update).toHaveBeenCalledWith({ imageCount: 3 });
  fireEvent.change(screen.getByTestId('image-timeout'), { target: { value: '60' } });
  expect(update).toHaveBeenCalledWith({ imageTimeoutMs: 60000 });
});

test('ImagePanel：已保存模型不在列表时仍显示；发现/检测失败展示原因；空态与密钥保存', async () => {
  const update = vi.fn();
  const failing = fakeImage({
    listModels: vi.fn(async () => {
      throw new Error('模型接口 404');
    }),
    probe: vi.fn(async () => {
      throw new Error('连接被拒绝');
    }),
  });
  const settings = fakeSettings();
  const view = render(
    <ImagePanel
      settings={settings}
      image={failing}
      config={form({ update, values: { ...VALUES, imageModel: 'saved-model' } })}
    />,
  );
  expect(await screen.findByText('模型接口 404')).toBeInTheDocument();
  expect(screen.getByTestId('image-model')).toHaveValue('saved-model');
  await userEvent.click(screen.getByTestId('image-probe'));
  expect(await screen.findByText('连接被拒绝')).toBeInTheDocument();
  const keyInput = screen.getByLabelText('图像生成 API Key');
  await userEvent.type(keyInput, 'img-secret');
  await userEvent.click(screen.getByText('保存'));
  await waitFor(() => expect(settings.saveImageKey).toHaveBeenCalledWith('img-secret'));
  expect(screen.getByTestId('image-key-status')).toHaveTextContent('图像生成 API Key');
  view.unmount();

  const noImage = render(
    <ImagePanel
      settings={settings}
      config={form({ values: { ...VALUES, imageModel: '', imageUrl: '' } })}
    />,
  );
  expect(screen.getByTestId('image-redetect')).toBeDisabled();
  expect(screen.getByTestId('image-probe')).toBeDisabled();
  expect(screen.queryByRole('alert')).toBeNull();
  noImage.rerender(
    <ImagePanel
      settings={settings}
      image={failing}
      config={form({ values: null, error: '配置读不到' })}
    />,
  );
  expect(screen.getByText('配置读不到')).toBeInTheDocument();
  noImage.rerender(
    <ImagePanel
      settings={settings}
      image={failing}
      config={form({ values: null, loading: true })}
    />,
  );
  expect(screen.getByText('正在读取配置…')).toBeInTheDocument();
});

test('ImagePanel：服务返回无图像模型、无配置读取错误与保存失败展示', async () => {
  const image = fakeImage({
    listModels: vi.fn(async () => ['llm-a', 'llm-b']),
  });
  const config = form({ error: '保存配置失败' });
  render(<ImagePanel settings={fakeSettings()} image={image} config={config} />);
  expect(await screen.findByText('服务返回了 2 个模型，但没有匹配到图像模型')).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent('保存配置失败');
  await userEvent.click(screen.getByTestId('image-save'));
  expect(config.save).toHaveBeenCalledTimes(1);
});

test('SpeechPanel：自动发现语音模型、音色/语速/格式、连接检测与试听', async () => {
  const speech = fakeSpeech();
  const player = { play: vi.fn(async () => undefined), stop: vi.fn() };
  configureSpeech(undefined, player);
  const update = vi.fn();
  render(<SpeechPanel settings={fakeSettings()} speech={speech} config={form({ update })} />);
  expect(await screen.findByText(/已发现 2 个语音模型（共 3 个模型）/)).toBeInTheDocument();
  await userEvent.click(screen.getByTestId('tts-probe'));
  expect(await screen.findByTestId('tts-probe-result')).toHaveTextContent(
    '连接正常，将使用模型：tts-1',
  );
  await userEvent.click(screen.getByTestId('tts-redetect'));
  await waitFor(() => expect(speech.listModels).toHaveBeenCalledTimes(2));
  await userEvent.click(screen.getByTestId('tts-preview'));
  await waitFor(() => expect(player.play).toHaveBeenCalled());
  expect(speech.synthesize).toHaveBeenCalledWith(
    {
      text: '你好，这是砚的语音试听。',
      voice: 'alloy',
      speed: 1,
      format: 'mp3',
    },
    'zh-Hans',
  );
  expect(await screen.findByTestId('tts-probe-result')).toHaveTextContent(
    '试听已播放（mp3，audio/mpeg）',
  );

  fireEvent.change(screen.getByTestId('tts-url'), { target: { value: 'http://127.0.0.1:9100' } });
  expect(update).toHaveBeenCalledWith({ ttsUrl: 'http://127.0.0.1:9100' });
  fireEvent.change(screen.getByTestId('tts-voice'), { target: { value: 'nova' } });
  expect(update).toHaveBeenCalledWith({ ttsVoice: 'nova' });
  fireEvent.change(screen.getByTestId('tts-speed'), { target: { value: '1.4' } });
  expect(update).toHaveBeenCalledWith({ ttsSpeed: 1.4 });
  fireEvent.change(screen.getByTestId('tts-format'), { target: { value: 'wav' } });
  expect(update).toHaveBeenCalledWith({ ttsFormat: 'wav' });
  fireEvent.change(screen.getByTestId('tts-model'), { target: { value: 'kokoro' } });
  expect(update).toHaveBeenCalledWith({ ttsModel: 'kokoro' });
});

test('SpeechPanel：发现/探活/试听失败、无服务和空配置状态', async () => {
  const speech = fakeSpeech({
    listModels: vi.fn(async () => {
      throw new Error('models 500');
    }),
    probe: vi.fn(async () => {
      throw new Error('probe failed');
    }),
    synthesize: vi.fn(async () => {
      throw new Error('合成失败：507');
    }),
  });
  const settings = fakeSettings();
  const view = render(
    <SpeechPanel
      settings={settings}
      speech={speech}
      config={form({ values: { ...VALUES, ttsModel: 'saved-tts' } })}
    />,
  );
  expect(await screen.findByText('models 500')).toBeInTheDocument();
  expect(screen.getByTestId('tts-model')).toHaveValue('saved-tts');
  await userEvent.click(screen.getByTestId('tts-probe'));
  expect(await screen.findByText('probe failed')).toBeInTheDocument();
  await userEvent.click(screen.getByTestId('tts-preview'));
  expect(await screen.findByText('合成失败：507')).toBeInTheDocument();
  const keyInput = screen.getByLabelText('语音合成 API Key');
  await userEvent.type(keyInput, 'tts-secret');
  await userEvent.click(within(keyInput.closest('form')!).getByText('保存'));
  await waitFor(() => expect(settings.saveTtsKey).toHaveBeenCalledWith('tts-secret'));
  view.unmount();

  const noSpeech = render(
    <SpeechPanel
      settings={settings}
      config={form({ values: { ...VALUES, ttsModel: '', ttsUrl: '' } })}
    />,
  );
  expect(screen.getByTestId('tts-redetect')).toBeDisabled();
  expect(screen.getByTestId('tts-preview')).toBeDisabled();
  await userEvent.click(screen.getByTestId('tts-save'));
  expect(screen.getByTestId('tts-save')).toBeEnabled();
  noSpeech.rerender(
    <SpeechPanel settings={settings} speech={speech} config={form({ values: null })} />,
  );
  expect(screen.getByText('当前环境不支持读写 config.toml')).toBeInTheDocument();
});

test('SpeechPanel：无语音模型与保存中状态', async () => {
  const speech = fakeSpeech({ listModels: vi.fn(async () => ['llm-a']) });
  const config = form({ saving: true });
  render(<SpeechPanel settings={fakeSettings()} speech={speech} config={config} />);
  expect(await screen.findByText('服务返回了 1 个模型，但没有匹配到语音模型')).toBeInTheDocument();
  expect(screen.getByTestId('tts-save')).toHaveTextContent('保存中…');
  expect(screen.getByTestId('tts-save')).toBeDisabled();
});

test('RoutingPanel：展示可发现模型、跟随默认与当前生效模型，保存后同步路由存储', async () => {
  const settings = fakeSettings({
    models: ['qwen', 'deepseek'],
    config: { routeChatModel: 'deepseek', llmModel: 'qwen' },
  });
  const update = vi.fn();
  const save = vi.fn(async () => ({
    ...VALUES,
    llmModel: 'qwen',
    routeChatModel: 'saved-route',
    routeWritingModel: '',
    routeTranslateModel: '',
  }));
  render(
    <RoutingPanel
      settings={settings}
      config={form({
        update,
        save,
        values: { ...VALUES, llmModel: 'qwen', routeChatModel: 'deepseek' },
      })}
    />,
  );
  expect(await screen.findByTestId('routing-chat')).toHaveValue('deepseek');
  expect(screen.getByTestId('routing-effective-chat')).toHaveTextContent('当前生效：deepseek');
  expect(screen.getByTestId('routing-effective-writing')).toHaveTextContent('当前生效：qwen');
  expect((await screen.findAllByRole('option', { name: 'deepseek' })).length).toBeGreaterThan(0);
  fireEvent.change(screen.getByTestId('routing-translate'), { target: { value: 'deepseek' } });
  expect(update).toHaveBeenCalledWith({ routeTranslateModel: 'deepseek' });
  await userEvent.click(screen.getByTestId('routing-save'));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(JSON.parse(window.localStorage.getItem('touchstone.model.routing') ?? '{}')).toEqual({
    chat: 'saved-route',
    writing: '',
    translate: '',
  });
  await userEvent.click(screen.getByTestId('routing-redetect'));
  await waitFor(() => expect(settings.listLlmModels).toHaveBeenCalledTimes(2));
});

test('RoutingPanel：发现失败、无模型提示、默认模型空白与保存未成功', async () => {
  const failing = fakeSettings({
    modelsError: 'models 500',
    config: { llmModel: '' },
  });
  const save = vi.fn(async () => null);
  const view = render(<RoutingPanel settings={failing} config={form({ save })} />);
  expect(await screen.findByText('models 500')).toBeInTheDocument();
  expect(screen.getAllByRole('option', { name: '跟随默认（自动选择）' }).length).toBe(3);
  services.modelRouting.save({ chat: 'old' });
  await userEvent.click(screen.getByTestId('routing-save'));
  await waitFor(() => expect(save).toHaveBeenCalled());
  expect(JSON.parse(window.localStorage.getItem('touchstone.model.routing') ?? '{}').chat).toBe(
    'old',
  );
  view.unmount();

  const empty = fakeSettings({ models: [] });
  const second = render(<RoutingPanel settings={empty} config={form()} />);
  expect(await screen.findByText(/未发现可选模型/)).toBeInTheDocument();
  second.rerender(
    <RoutingPanel settings={empty} config={form({ values: null, error: '读取失败' })} />,
  );
  expect(screen.getByText('读取失败')).toBeInTheDocument();
});

test('PromptVariablesCard：展示变量说明、实时预览、未知与缺失变量提示', async () => {
  services.chatPreferences.save({
    ...services.chatPreferences.load(),
    systemPrompt:
      '你好 {{user_name}}，今天是 {{date}}，在 {{workspace}} 处理 {{note_title}}，{{unknown_var}} 与 {{workspace}}',
  });
  render(<PromptVariablesCard />);
  expect(screen.getByTestId('prompt-variable-list')).toHaveTextContent('{{user_name}}');
  expect(screen.getByTestId('prompt-variable-list')).toHaveTextContent('{{note_title}}');
  expect(screen.getByTestId('prompt-variable-preview')).toHaveTextContent('{{unknown_var}}');
  expect(screen.getByTestId('prompt-unknown')).toHaveTextContent('{{unknown_var}}');
  fireEvent.change(screen.getByTestId('prompt-preview-name'), { target: { value: '阿砚' } });
  expect(screen.getByTestId('prompt-variable-preview')).toHaveTextContent('你好 阿砚');
  fireEvent.change(screen.getByTestId('prompt-preview-workspace'), { target: { value: '' } });
  expect(screen.getByTestId('prompt-missing')).toHaveTextContent('{{workspace}}');
  fireEvent.change(screen.getByTestId('prompt-preview-note'), { target: { value: '周报' } });
  expect(screen.getByTestId('prompt-variable-preview')).toHaveTextContent('周报');
});

test('PromptVariablesCard：没有自定义提示词时显示兜底模板', () => {
  services.chatPreferences.save({
    ...services.chatPreferences.load(),
    systemPrompt: '',
    queryModePrompt: '',
  });
  render(<PromptVariablesCard />);
  expect(screen.getByTestId('prompt-variable-preview')).toHaveTextContent('未填写自定义提示词');
});

test('SpeechPanel：已配置语音 Key 可保存/清除，保存失败给出原因', async () => {
  const settings = fakeSettings();
  const saveTtsKey = vi.fn(async () => undefined);
  const clearTtsKey = vi.fn(async () => undefined);
  vi.mocked(settings.ttsKeyStatus).mockResolvedValue('configured');
  vi.spyOn(settings, 'saveTtsKey').mockImplementation(saveTtsKey);
  vi.spyOn(settings, 'clearTtsKey').mockImplementation(clearTtsKey);
  render(<SpeechPanel settings={settings} speech={fakeSpeech()} config={form()} />);
  const input = screen.getByLabelText('语音合成 API Key');
  const formEl = input.closest('form')!;
  await userEvent.type(input, 'tts-secret');
  await userEvent.click(within(formEl).getByText('保存'));
  await waitFor(() => expect(saveTtsKey).toHaveBeenCalledWith('tts-secret'));
  expect(await screen.findByText('API Key 已保存到本地凭据文件')).toBeInTheDocument();
  await userEvent.click(within(formEl).getByRole('button', { name: '清除' }));
  await waitFor(() => expect(clearTtsKey).toHaveBeenCalledTimes(1));
  expect(await screen.findByText('已清除本地保存的 API Key')).toBeInTheDocument();
  saveTtsKey.mockRejectedValueOnce(new Error('钥匙串不可写'));
  await userEvent.type(screen.getByLabelText('语音合成 API Key'), 'again');
  await userEvent.click(within(formEl).getByText('保存'));
  expect(await screen.findByText('钥匙串不可写')).toBeInTheDocument();
});

test('ImagePanel：已配置图像 Key 可清除', async () => {
  const settings = fakeSettings();
  vi.mocked(settings.imageKeyStatus).mockResolvedValue('configured');
  const clearImageKey = vi.fn(async () => undefined);
  vi.spyOn(settings, 'clearImageKey').mockImplementation(clearImageKey);
  render(<ImagePanel settings={settings} image={fakeImage()} config={form()} />);
  await waitFor(() => expect(screen.getByTestId('image-key-status')).toHaveTextContent('已配置'));
  await userEvent.click(screen.getByText('清除'));
  await waitFor(() => expect(clearImageKey).toHaveBeenCalledTimes(1));
  expect(await screen.findByText('已清除本地保存的 API Key')).toBeInTheDocument();
});

test('SpeechPanel 语音输入区：自动发现转写模型、连接检测、参数更新与保存', async () => {
  const stt = fakeStt();
  const update = vi.fn();
  const save = vi.fn(async () => VALUES);
  render(<SpeechPanel settings={fakeSettings()} stt={stt} config={form({ update, save })} />);
  expect(await screen.findByText(/已发现 1 个转写模型（共 3 个模型）/)).toBeInTheDocument();
  const select = screen.getByTestId('stt-model');
  expect(within(select).getByRole('option', { name: 'whisper-1' })).toBeInTheDocument();
  expect(within(select).queryByRole('option', { name: 'tts-1' })).toBeNull();
  const listCalls = vi.mocked(stt.listModels).mock.calls.length;
  await userEvent.click(screen.getByTestId('stt-redetect'));
  await waitFor(() =>
    expect(vi.mocked(stt.listModels).mock.calls.length).toBeGreaterThan(listCalls),
  );
  await userEvent.click(screen.getByTestId('stt-probe'));
  expect(await screen.findByTestId('stt-probe-result')).toHaveTextContent(
    '连接正常，将使用转写模型：whisper-1',
  );
  fireEvent.change(screen.getByTestId('stt-url'), { target: { value: 'http://127.0.0.1:9300' } });
  expect(update).toHaveBeenCalledWith({ sttUrl: 'http://127.0.0.1:9300' });
  fireEvent.change(screen.getByTestId('stt-model'), { target: { value: 'whisper-1' } });
  expect(update).toHaveBeenCalledWith({ sttModel: 'whisper-1' });
  await userEvent.click(screen.getByTestId('stt-save'));
  expect(save).toHaveBeenCalledTimes(1);
});

test('SpeechPanel 语音输入区：无转写模型、发现/探活失败与无服务状态', async () => {
  const noModels = fakeStt({ listModels: vi.fn(async () => ['llm-a', 'tts-1']) });
  const view = render(<SpeechPanel stt={noModels} config={form()} />);
  expect(await screen.findByText(/没有匹配到转写模型/)).toBeInTheDocument();
  view.unmount();

  const failing = fakeStt({
    listModels: vi.fn(async () => {
      throw new Error('models 500');
    }),
    probe: vi.fn(async () => {
      throw new Error('stt probe failed');
    }),
  });
  const second = render(
    <SpeechPanel stt={failing} config={form({ values: { ...VALUES, sttModel: 'saved-stt' } })} />,
  );
  expect(await screen.findByText('models 500')).toBeInTheDocument();
  expect(screen.getByTestId('stt-model')).toHaveValue('saved-stt');
  await userEvent.click(screen.getByTestId('stt-probe'));
  expect(await screen.findByText('stt probe failed')).toBeInTheDocument();
  second.unmount();

  render(<SpeechPanel config={form()} />);
  expect(screen.getByTestId('stt-redetect')).toBeDisabled();
  expect(screen.getByTestId('stt-probe')).toBeDisabled();
});

test('SpeechPanel 试听把当前 locale 传给语音合成服务', async () => {
  const speech = fakeSpeech();
  const player = { play: vi.fn(async () => undefined), stop: vi.fn() };
  configureSpeech(undefined, player);
  const local = createTestServices();
  local.locale.set('en');
  renderWithServices(
    <SpeechPanel settings={fakeSettings()} speech={speech} config={form()} />,
    local,
  );
  await waitFor(() => expect(speech.listModels).toHaveBeenCalled());
  await userEvent.click(screen.getByTestId('tts-preview'));
  await waitFor(() => expect(player.play).toHaveBeenCalled());
  expect(speech.synthesize).toHaveBeenCalledWith(
    {
      text: 'Hello, this is a Touchstone speech preview.',
      voice: 'alloy',
      speed: 1,
      format: 'mp3',
    },
    'en',
  );
});

test('SpeechPanel 语音输入区：专用转写 Key 可保存与清除，且不串到语音合成 Key', async () => {
  const settings = fakeSettings();
  const saveSttKey = vi.fn(async () => undefined);
  const clearSttKey = vi.fn(async () => undefined);
  vi.spyOn(settings, 'saveSttKey').mockImplementation(saveSttKey);
  vi.spyOn(settings, 'clearSttKey').mockImplementation(clearSttKey);
  render(<SpeechPanel settings={settings} stt={fakeStt()} config={form()} />);
  expect(await screen.findByTestId('stt-key-status')).toHaveTextContent('语音转写 API Key：未配置');
  const input = screen.getByLabelText('语音转写 API Key');
  const formEl = input.closest('form')!;
  await userEvent.type(input, 'stt-secret');
  await userEvent.click(within(formEl).getByRole('button', { name: '保存' }));
  await waitFor(() => expect(saveSttKey).toHaveBeenCalledWith('stt-secret'));
  expect(await screen.findByTestId('stt-key-status')).toHaveTextContent('已配置');
  expect(settings.saveTtsKey).not.toHaveBeenCalled();
  await userEvent.click(within(formEl).getByRole('button', { name: '清除' }));
  await waitFor(() => expect(clearSttKey).toHaveBeenCalledTimes(1));
  expect(await screen.findByTestId('stt-key-status')).toHaveTextContent('未配置');
});
