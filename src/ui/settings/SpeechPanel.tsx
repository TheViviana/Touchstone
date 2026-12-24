import { filterSpeechModels } from '@kernel';
import { TTS_FORMAT_OPTIONS, TTS_SPEED_MAX, TTS_SPEED_MIN, TTS_VOICE_OPTIONS } from '@services';
import type { SettingsService, SpeechService, SttService } from '@services';
import { useCallback, useEffect, useState } from 'react';
import { playAudioPreview } from '../speech/speech-runtime';
import { SttSection } from './SttSection';
import { keyStatusLabel, useSecretKey } from './useSecretKey';
import type { ConfigFormState } from './useConfigForm';

export interface SpeechPanelProps {
  settings?: SettingsService;
  speech?: SpeechService;
  stt?: SttService;
  config: ConfigFormState;
}

const PREVIEW_TEXT = '你好，这是砚的语音试听。';

/** 语音设置：OpenAI 兼容 /v1/audio/speech 服务、自动发现的语音模型、音色与试听。 */
export function SpeechPanel({ settings, speech, stt, config }: SpeechPanelProps) {
  const key = useSecretKey(settings, 'tts');
  const values = config.values;
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const discover = useCallback(async () => {
    if (!speech) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const list = await speech.listModels();
      setModels(list);
      const filtered = filterSpeechModels(list);
      setMessage(
        filtered.length > 0
          ? `已发现 ${filtered.length} 个语音模型（共 ${list.length} 个模型）`
          : `服务返回了 ${list.length} 个模型，但没有匹配到语音模型`,
      );
    } catch (cause) {
      setModels([]);
      setError(cause instanceof Error ? cause.message : '模型发现失败');
    } finally {
      setBusy(false);
    }
  }, [speech]);

  useEffect(() => {
    void discover();
  }, [discover]);

  async function probeConnection(): Promise<void> {
    if (!speech || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await speech.probe();
      setNotice(`连接正常，将使用模型：${result.model}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '连接检测失败');
    } finally {
      setBusy(false);
    }
  }

  async function preview(): Promise<void> {
    if (!speech || busy || !values) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const audio = await speech.synthesize({
        text: PREVIEW_TEXT,
        voice: values.ttsVoice,
        speed: values.ttsSpeed,
        format: values.ttsFormat,
      });
      await playAudioPreview(audio.bytes, audio.mediaType);
      setNotice(`试听已播放（${audio.format}，${audio.mediaType}）`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '试听失败');
    } finally {
      setBusy(false);
    }
  }

  if (!values) {
    return (
      <div className="settings-panel" data-testid="settings-panel-speech">
        <p className="settings-hint">
          {config.loading ? '正在读取配置…' : config.error || '当前环境不支持读写 config.toml'}
        </p>
      </div>
    );
  }

  const speechModels = filterSpeechModels(models);
  const selectable =
    values.ttsModel && !speechModels.includes(values.ttsModel)
      ? [values.ttsModel, ...speechModels]
      : speechModels;

  return (
    <div className="settings-panel" data-testid="settings-panel-speech">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">语音合成（朗读）</h3>
          <p className="settings-card__desc">
            兼容 OpenAI
            语音接口（/v1/models、/v1/audio/speech）的本地或自定义服务；试听只在点击按钮时发送请求，不依赖系统原生语音。
          </p>
        </div>
        <div className="settings-form-grid">
          <label className="settings-field settings-field--wide">
            <span>服务地址（留空跟随模型服务地址）</span>
            <input
              className="input"
              aria-label="语音服务地址"
              data-testid="tts-url"
              placeholder={values.llmUrl || '例如 http://127.0.0.1:8000'}
              value={values.ttsUrl}
              onChange={(event) => config.update({ ttsUrl: event.target.value })}
            />
          </label>
          <label className="settings-field">
            <span>模型（从 /v1/models 自动发现）</span>
            <select
              className="input input--select"
              aria-label="语音合成模型"
              data-testid="tts-model"
              value={values.ttsModel}
              onChange={(event) => config.update({ ttsModel: event.target.value })}
            >
              <option value="">自动选择（首个可用语音模型）</option>
              {selectable.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>音色（可从下拉选择或自定义）</span>
            <input
              className="input"
              list="tts-voice-options"
              aria-label="语音音色"
              data-testid="tts-voice"
              value={values.ttsVoice}
              onChange={(event) => config.update({ ttsVoice: event.target.value })}
            />
            <datalist id="tts-voice-options">
              {TTS_VOICE_OPTIONS.map((voice) => (
                <option key={voice} value={voice} />
              ))}
            </datalist>
          </label>
          <label className="settings-field">
            <span>
              语速（{TTS_SPEED_MIN}–{TTS_SPEED_MAX}）
            </span>
            <input
              className="input"
              type="number"
              step={0.05}
              min={TTS_SPEED_MIN}
              max={TTS_SPEED_MAX}
              aria-label="语音语速"
              data-testid="tts-speed"
              value={values.ttsSpeed}
              onChange={(event) => config.update({ ttsSpeed: Number(event.target.value) || 1 })}
            />
          </label>
          <label className="settings-field">
            <span>输出格式</span>
            <select
              className="input input--select"
              aria-label="语音输出格式"
              data-testid="tts-format"
              value={values.ttsFormat}
              onChange={(event) => config.update({ ttsFormat: event.target.value })}
            >
              {TTS_FORMAT_OPTIONS.map((format) => (
                <option key={format} value={format}>
                  {format}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--ghost"
            data-testid="tts-redetect"
            disabled={!speech || busy}
            onClick={() => void discover()}
          >
            重新检测
          </button>
          <button
            type="button"
            className="button button--ghost"
            data-testid="tts-probe"
            disabled={!speech || busy}
            onClick={() => void probeConnection()}
          >
            连接检测
          </button>
          <button
            type="button"
            className="button button--ghost"
            data-testid="tts-preview"
            disabled={!speech || busy}
            onClick={() => void preview()}
          >
            试听
          </button>
          <button
            type="button"
            className="button button--accent"
            data-testid="tts-save"
            disabled={config.saving}
            onClick={() => {
              setError('');
              void config.save();
            }}
          >
            {config.saving ? '保存中…' : '保存配置'}
          </button>
        </div>
        {message ? (
          <p className="settings-hint settings-message" role="status">
            {message}
          </p>
        ) : null}
        {notice ? (
          <p
            className="settings-hint settings-message"
            data-testid="tts-probe-result"
            role="status"
          >
            {notice}
          </p>
        ) : null}
        {config.message ? <p className="settings-hint settings-message">{config.message}</p> : null}
        {error || config.error ? (
          <p className="error-banner" role="alert">
            {error || config.error}
          </p>
        ) : null}
        <p className="settings-hint">
          检测与试听使用已保存的配置；修改地址或模型后请先点「保存配置」。阅读与对话中的「朗读」只朗读清理协议标记后的正文，长文本会自动按句分段合成。
        </p>
      </section>
      {settings ? (
        <div className="settings-key-block">
          <p className="settings-key-status" data-testid="tts-key-status">
            语音合成 API Key：{keyStatusLabel(key.status)}（未配置时沿用模型服务 Key）
          </p>
          <form
            className="settings-key-form"
            onSubmit={(event) => {
              event.preventDefault();
              void key.save();
            }}
          >
            <input
              className="input"
              type="password"
              aria-label="语音合成 API Key"
              autoComplete="off"
              spellCheck={false}
              placeholder="留空使用模型服务 API Key，或粘贴专用 Key"
              value={key.draft}
              disabled={key.busy}
              onChange={(event) => key.setDraft(event.target.value)}
            />
            <div className="settings-key-actions">
              <button
                type="submit"
                className="button button--ghost"
                disabled={key.busy || key.draft.trim() === ''}
              >
                保存
              </button>
              <button
                type="button"
                className="button button--ghost"
                disabled={key.busy || key.status !== 'configured'}
                onClick={() => void key.clear()}
              >
                清除
              </button>
            </div>
          </form>
          <p className="settings-hint settings-message" role="status">
            {key.message || 'Key 只保存在本机凭据文件中，不写入 config.toml、不进入日志、不回显。'}
          </p>
        </div>
      ) : null}
      <SttSection settings={settings} stt={stt} config={config} />
    </div>
  );
}
