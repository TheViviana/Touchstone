import type { AppConfigValues, SettingsService } from '@services';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { detectModelProvider } from '../settings/model-providers';
import { requestOpenSettings } from '../settings/settings-events';

export interface ModelPickerProps {
  settings?: SettingsService;
  /** 空串表示使用 RAG2 桥自动选择的默认模型。 */
  value: string;
  onChange(model: string): void;
  disabled?: boolean;
}

/**
 * 对话页模型切换器（AnythingLLM 形制）：按钮弹出当前提供商的可用模型列表，
 * 选项优先来自 `/v1/models` 自动发现；发现失败或服务不返回列表时仍可手动输入模型名。
 */
export function ModelPicker({ settings, value, onChange, disabled }: ModelPickerProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [providerLabel, setProviderLabel] = useState('当前模型服务');
  const [config, setConfig] = useState<AppConfigValues | null>(null);
  const [message, setMessage] = useState('');
  const [manualOpen, setManualOpen] = useState(false);
  const [manualModel, setManualModel] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  useEffect(() => {
    if (!settings) return;
    let cancelled = false;
    async function load(): Promise<void> {
      setLoading(true);
      setMessage('');
      try {
        const loaded = await settings!.loadConfig();
        if (cancelled) return;
        setConfig(loaded);
        setProviderLabel(detectModelProvider(loaded.llmUrl).label);
        if (settings!.listLlmModels) {
          const list = await settings!.listLlmModels();
          if (!cancelled) setModels(list);
        }
      } catch (error) {
        if (!cancelled) {
          setMessage(error instanceof Error ? error.message : '无法获取模型列表');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [settings]);

  async function choose(rawModel: string): Promise<void> {
    const model = rawModel.trim();
    onChange(model);
    setOpen(false);
    setManualOpen(false);
    setManualModel(model);
    setMessage('');
    if (!settings) return;
    try {
      const base = config ?? (await settings.loadConfig());
      const saved = await settings.saveConfig({ ...base, llmModel: model });
      setConfig(saved);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '保存模型选择失败');
    }
  }

  function submitManual(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (manualModel.trim() === '') return;
    void choose(manualModel);
  }

  return (
    <div className="model-picker" ref={rootRef}>
      <button
        type="button"
        className="model-picker__trigger"
        data-testid="chat-model-picker"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`对话模型：${value || '自动选择'}`}
        disabled={disabled || !settings}
        title={settings ? '切换对话模型' : '当前环境未接入模型服务设置'}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="model-picker__dot" aria-hidden="true" />
        <span className="model-picker__name">{value || '自动模型 · RAG 桥'}</span>
        <span className="model-picker__chevron" aria-hidden="true">
          ▾
        </span>
      </button>
      {message && !open ? (
        <span className="model-picker__error" role="status">
          {message}
        </span>
      ) : null}
      {open ? (
        <div className="model-picker__menu" role="listbox" aria-label="选择对话模型">
          <div className="model-picker__head">
            <span className="model-picker__provider">{providerLabel}</span>
            <button
              type="button"
              className="model-picker__manage"
              aria-label="管理模型"
              onClick={() => {
                setOpen(false);
                requestOpenSettings('models');
              }}
            >
              管理模型
            </button>
          </div>
          <button
            type="button"
            role="option"
            aria-selected={value === ''}
            className={`model-picker__option${value === '' ? ' model-picker__option--active' : ''}`}
            data-testid="chat-model-option"
            onClick={() => void choose('')}
          >
            <span>自动选择（RAG 桥默认，推荐）</span>
            {value === '' ? <span aria-hidden="true">✓</span> : null}
          </button>
          {loading ? <p className="model-picker__hint">正在读取可用模型…</p> : null}
          {!loading && models.length === 0 ? (
            <p className="model-picker__hint">
              {message || '未发现可选模型，可在设置里检查服务地址与 API Key'}
            </p>
          ) : null}
          {value && !models.includes(value) ? (
            <button
              type="button"
              role="option"
              aria-selected
              className="model-picker__option model-picker__option--active"
              data-testid="chat-model-option"
              onClick={() => void choose(value)}
            >
              <span>{value}（手动指定）</span>
              <span aria-hidden="true">✓</span>
            </button>
          ) : null}
          {models.map((model) => (
            <button
              key={model}
              type="button"
              role="option"
              aria-selected={value === model}
              className={`model-picker__option${value === model ? ' model-picker__option--active' : ''}`}
              data-testid="chat-model-option"
              onClick={() => void choose(model)}
            >
              <span>{model}</span>
              {value === model ? <span aria-hidden="true">✓</span> : null}
            </button>
          ))}
          {message && models.length > 0 ? <p className="model-picker__hint">{message}</p> : null}
          <div className="model-picker__manual-block">
            <button
              type="button"
              className="model-picker__manual-toggle"
              aria-expanded={manualOpen}
              data-testid="chat-model-manual-toggle"
              onClick={() => {
                if (!manualOpen) setManualModel(value);
                setManualOpen(!manualOpen);
              }}
            >
              {manualOpen ? '收起手动输入' : '手动输入模型名…'}
            </button>
            {manualOpen ? (
              <form className="model-picker__manual" onSubmit={submitManual}>
                <input
                  className="input"
                  aria-label="手动输入模型名"
                  data-testid="chat-model-manual-input"
                  placeholder="例如 Qwen3.5-9B-OptiQ-4bit"
                  value={manualModel}
                  onChange={(event) => setManualModel(event.target.value)}
                />
                <button
                  type="submit"
                  className="button button--accent"
                  data-testid="chat-model-manual-submit"
                  disabled={manualModel.trim() === ''}
                >
                  使用
                </button>
              </form>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
