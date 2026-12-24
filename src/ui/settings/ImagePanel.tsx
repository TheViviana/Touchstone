import { filterImageModels } from '@kernel';
import { IMAGE_SIZE_OPTIONS } from '@services';
import type { ImageService, SettingsService } from '@services';
import { useCallback, useEffect, useState } from 'react';
import { keyStatusLabel, useSecretKey } from './useSecretKey';
import type { ConfigFormState } from './useConfigForm';

export interface ImagePanelProps {
  settings?: SettingsService;
  image?: ImageService;
  config: ConfigFormState;
}

/** 图像生成设置：OpenAI 兼容服务地址、凭据、自动发现的图像模型与默认参数。 */
export function ImagePanel({ settings, image, config }: ImagePanelProps) {
  const key = useSecretKey(settings, 'image');
  const values = config.values;
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const discover = useCallback(async () => {
    if (!image) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const list = await image.listModels();
      setModels(list);
      const filtered = filterImageModels(list);
      setMessage(
        filtered.length > 0
          ? `已发现 ${filtered.length} 个图像模型（共 ${list.length} 个模型）`
          : `服务返回了 ${list.length} 个模型，但没有匹配到图像模型`,
      );
    } catch (cause) {
      setModels([]);
      setError(cause instanceof Error ? cause.message : '模型发现失败');
    } finally {
      setBusy(false);
    }
  }, [image]);

  useEffect(() => {
    void discover();
  }, [discover]);

  async function probeConnection(): Promise<void> {
    if (!image || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await image.probe();
      setNotice(`连接正常，将使用模型：${result.model}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '连接检测失败');
    } finally {
      setBusy(false);
    }
  }

  if (!values) {
    return (
      <div className="settings-panel" data-testid="settings-panel-image">
        <p className="settings-hint">
          {config.loading ? '正在读取配置…' : config.error || '当前环境不支持读写 config.toml'}
        </p>
      </div>
    );
  }

  const imageModels = filterImageModels(models);
  const selectable =
    values.imageModel && !imageModels.includes(values.imageModel)
      ? [values.imageModel, ...imageModels]
      : imageModels;

  return (
    <div className="settings-panel" data-testid="settings-panel-image">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">图像生成服务</h3>
          <p className="settings-card__desc">
            兼容 OpenAI
            图像接口（/v1/models、/v1/images/generations）的本地或自定义服务；连接检测只查模型列表，不会自动生成图片。
          </p>
        </div>
        <div className="settings-form-grid">
          <label className="settings-field settings-field--wide">
            <span>服务地址（留空跟随模型服务地址）</span>
            <input
              className="input"
              aria-label="图像生成服务地址"
              data-testid="image-url"
              placeholder={values.llmUrl || '例如 http://127.0.0.1:8000'}
              value={values.imageUrl}
              onChange={(event) => config.update({ imageUrl: event.target.value })}
            />
          </label>
          <label className="settings-field">
            <span>模型（从 /v1/models 自动发现）</span>
            <select
              className="input input--select"
              aria-label="图像生成模型"
              data-testid="image-model"
              value={values.imageModel}
              onChange={(event) => config.update({ imageModel: event.target.value })}
            >
              <option value="">自动选择（首个可用图像模型）</option>
              {selectable.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>默认尺寸 / 比例</span>
            <select
              className="input input--select"
              aria-label="默认图像尺寸"
              data-testid="image-size"
              value={values.imageSize}
              onChange={(event) => config.update({ imageSize: event.target.value })}
            >
              {IMAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>每次生成数量（1–4）</span>
            <input
              className="input"
              type="number"
              min={1}
              max={4}
              aria-label="每次生成数量"
              data-testid="image-count"
              value={values.imageCount}
              onChange={(event) => config.update({ imageCount: Number(event.target.value) || 1 })}
            />
          </label>
          <label className="settings-field">
            <span>请求超时（秒，10–300）</span>
            <input
              className="input"
              type="number"
              min={10}
              max={300}
              aria-label="图像请求超时"
              data-testid="image-timeout"
              value={Math.round(values.imageTimeoutMs / 1000)}
              onChange={(event) =>
                config.update({ imageTimeoutMs: (Number(event.target.value) || 120) * 1000 })
              }
            />
          </label>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--ghost"
            data-testid="image-redetect"
            disabled={!image || busy}
            onClick={() => void discover()}
          >
            重新检测
          </button>
          <button
            type="button"
            className="button button--ghost"
            data-testid="image-probe"
            disabled={!image || busy}
            onClick={() => void probeConnection()}
          >
            连接检测
          </button>
          <button
            type="button"
            className="button button--accent"
            data-testid="image-save"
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
            data-testid="image-probe-result"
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
          检测与生成使用已保存的配置；修改地址或模型后请先点「保存配置」。
        </p>
      </section>
      {settings ? (
        <div className="settings-key-block">
          <p className="settings-key-status" data-testid="image-key-status">
            图像生成 API Key：{keyStatusLabel(key.status)}（未配置时沿用模型服务 Key）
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
              aria-label="图像生成 API Key"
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
    </div>
  );
}
