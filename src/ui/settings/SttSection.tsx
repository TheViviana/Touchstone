import { filterTranscribeModels } from '@kernel';
import type { SettingsService, SttService } from '@services';
import { useCallback, useEffect, useState } from 'react';
import { keyStatusLabel, useSecretKey } from './useSecretKey';
import type { ConfigFormState } from './useConfigForm';

export interface SttSectionProps {
  settings?: SettingsService;
  stt?: SttService;
  config: ConfigFormState;
}

/** 语音输入（语音转文字）：OpenAI 兼容 /v1/audio/transcriptions，自动发现 whisper/transcribe/asr 模型。 */
export function SttSection({ settings, stt, config }: SttSectionProps) {
  const key = useSecretKey(settings, 'stt');
  const values = config.values;
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const discover = useCallback(async () => {
    if (!stt) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const list = await stt.listModels();
      setModels(list);
      const filtered = filterTranscribeModels(list);
      setMessage(
        filtered.length > 0
          ? `已发现 ${filtered.length} 个转写模型（共 ${list.length} 个模型）`
          : `服务返回了 ${list.length} 个模型，但没有匹配到转写模型（whisper/transcribe/asr 等）`,
      );
    } catch (cause) {
      setModels([]);
      setError(cause instanceof Error ? cause.message : '转写模型发现失败');
    } finally {
      setBusy(false);
    }
  }, [stt]);

  useEffect(() => {
    void discover();
  }, [discover]);

  async function probeConnection(): Promise<void> {
    if (!stt || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await stt.probe();
      setNotice(`连接正常，将使用转写模型：${result.model}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '转写连接检测失败');
    } finally {
      setBusy(false);
    }
  }

  if (!values) return null;
  const transcribeModels = filterTranscribeModels(models);
  const selectable =
    values.sttModel && !transcribeModels.includes(values.sttModel)
      ? [values.sttModel, ...transcribeModels]
      : transcribeModels;

  return (
    <>
      <section className="settings-card" data-testid="stt-section">
        <div className="settings-card__head">
          <h3 className="settings-card__title">语音输入（语音转文字）</h3>
          <p className="settings-card__desc">
            兼容 OpenAI
            语音转写接口（/v1/models、/v1/audio/transcriptions）的本地或自定义服务；点击麦克风才开始录音，停止后上传转写，单次最长
            120 秒 / 25 MB，不依赖系统听写。
          </p>
        </div>
        <div className="settings-form-grid">
          <label className="settings-field settings-field--wide">
            <span>转写服务地址（留空依次跟随语音合成、模型服务地址）</span>
            <input
              className="input"
              aria-label="语音转写服务地址"
              data-testid="stt-url"
              placeholder={values.ttsUrl || values.llmUrl || '例如 http://127.0.0.1:8000'}
              value={values.sttUrl}
              onChange={(event) => config.update({ sttUrl: event.target.value })}
            />
          </label>
          <label className="settings-field settings-field--wide">
            <span>转写模型（从 /v1/models 自动发现）</span>
            <select
              className="input input--select"
              aria-label="语音转写模型"
              data-testid="stt-model"
              value={values.sttModel}
              onChange={(event) => config.update({ sttModel: event.target.value })}
            >
              <option value="">自动选择（首个可用转写模型）</option>
              {selectable.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--ghost"
            data-testid="stt-redetect"
            disabled={!stt || busy}
            onClick={() => void discover()}
          >
            重新检测
          </button>
          <button
            type="button"
            className="button button--ghost"
            data-testid="stt-probe"
            disabled={!stt || busy}
            onClick={() => void probeConnection()}
          >
            连接检测
          </button>
          <button
            type="button"
            className="button button--accent"
            data-testid="stt-save"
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
            data-testid="stt-probe-result"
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
          检测只读取
          /v1/models，不发送音频、不消耗转写额度；修改地址或模型后请先点「保存配置」。录音入口在对话输入框左下角与笔记工具栏；首次点击会请求麦克风权限。
        </p>
      </section>
      {settings ? (
        <div className="settings-key-block">
          <p className="settings-key-status" data-testid="stt-key-status">
            语音转写 API Key：{keyStatusLabel(key.status)}（未配置时沿用语音合成/模型服务 Key）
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
              aria-label="语音转写 API Key"
              autoComplete="off"
              spellCheck={false}
              placeholder="留空沿用语音合成/模型服务 API Key，或粘贴专用 Key"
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
    </>
  );
}
