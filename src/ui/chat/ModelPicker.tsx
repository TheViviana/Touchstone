import type { AppConfigValues, SettingsService } from '@services';
import { useCallback, useEffect, useRef, useState } from 'react';
import { detectModelProvider } from '../settings/model-providers';
import { requestOpenSettings } from '../settings/settings-events';
import { Icon } from '../shell/Icon';

export interface ModelPickerProps {
  settings?: SettingsService;
  /** 空串表示使用 RAG2 桥自动选择的默认模型。 */
  value: string;
  onChange(model: string): void;
  /** 模型路由里为对话指定的模型；仅用于显示当前生效模型。 */
  routedModel?: string;
  disabled?: boolean;
}

/**
 * 对话页模型切换器（AnythingLLM 形制）：按钮弹出当前提供商的可用模型列表，
 * 选项只来自 `/v1/models` 自动发现；每次打开菜单或点「重新检测」都会重新探测，不再提供手动输入兜底。
 */
export function ModelPicker({
  settings,
  value,
  onChange,
  routedModel = '',
  disabled,
}: ModelPickerProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [providerLabel, setProviderLabel] = useState('当前模型服务');
  const [config, setConfig] = useState<AppConfigValues | null>(null);
  const [message, setMessage] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);
  // 路由优先（与写作一致）：配置了对话路由时真正生效的是路由模型，触发器要如实显示。
  const shown = routedModel || value;

  useEffect(() => {
    const onPointerDown = (event: MouseEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const requestRef = useRef(0);
  const loadModels = useCallback(async (): Promise<void> => {
    if (!settings) return;
    const request = ++requestRef.current;
    setLoading(true);
    setMessage('');
    try {
      const loaded = await settings.loadConfig();
      if (request !== requestRef.current) return;
      setConfig(loaded);
      setProviderLabel(detectModelProvider(loaded.llmUrl).label);
      if (settings.listLlmModels) {
        const list = await settings.listLlmModels();
        if (request !== requestRef.current) return;
        setModels(list);
      }
    } catch (error) {
      if (request === requestRef.current) {
        setMessage(error instanceof Error ? error.message : '无法获取模型列表');
      }
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [settings]);

  useEffect(() => {
    void loadModels();
    return () => {
      requestRef.current += 1;
    };
  }, [loadModels]);

  async function choose(rawModel: string): Promise<void> {
    const model = rawModel.trim();
    onChange(model);
    setOpen(false);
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

  return (
    <div className="model-picker" ref={rootRef}>
      <button
        type="button"
        className="model-picker__trigger"
        data-testid="chat-model-picker"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`对话模型：${shown || '自动选择'}`}
        disabled={disabled || !settings}
        title={settings ? '切换对话模型' : '当前环境未接入模型服务设置'}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadModels();
        }}
      >
        <span className="model-picker__dot" aria-hidden="true" />
        <span className="model-picker__name">
          {shown ? (routedModel ? `${routedModel} · 路由` : shown) : '自动模型 · RAG 桥'}
        </span>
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
            <div className="model-picker__head-main">
              <span className="model-picker__head-icon" aria-hidden="true">
                <Icon name="logo" size={14} />
              </span>
              <span className="model-picker__titles">
                <span className="model-picker__title">选择模型</span>
                <span className="model-picker__provider">{providerLabel}</span>
              </span>
            </div>
            <div className="model-picker__head-actions">
              <button
                type="button"
                className="model-picker__manage"
                data-testid="chat-model-redetect"
                disabled={loading}
                onClick={() => void loadModels()}
              >
                <Icon name="refresh" size={12} />
                {loading ? '检测中…' : '重新检测'}
              </button>
              <button
                type="button"
                className="model-picker__manage"
                aria-label="管理模型"
                onClick={() => {
                  setOpen(false);
                  requestOpenSettings('models');
                }}
              >
                <Icon name="sliders" size={12} />
                管理模型
              </button>
            </div>
          </div>
          <button
            type="button"
            role="option"
            aria-selected={value === ''}
            className={`model-picker__option${value === '' ? ' model-picker__option--active' : ''}`}
            data-testid="chat-model-option"
            onClick={() => void choose('')}
          >
            <span className="model-picker__option-main">
              <span className="model-picker__option-icon" aria-hidden="true">
                <Icon name="logo" size={11} />
              </span>
              <span className="model-picker__option-label">自动选择（RAG 桥默认，推荐）</span>
            </span>
            {value === '' ? (
              <span className="model-picker__check" aria-hidden="true">
                <Icon name="check" size={11} />
              </span>
            ) : null}
          </button>
          {routedModel ? (
            <p className="model-picker__hint" data-testid="chat-model-route-hint">
              对话路由已设为「{routedModel}
              」，优先于此处选择；要改用其他模型请到设置里清空对话模型路由。
            </p>
          ) : null}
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
              <span className="model-picker__option-main">
                <span className="model-picker__option-icon" aria-hidden="true">
                  <Icon name="logo" size={11} />
                </span>
                <span className="model-picker__option-label">{value}（已保存选择）</span>
              </span>
              <span className="model-picker__check" aria-hidden="true">
                <Icon name="check" size={11} />
              </span>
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
              <span className="model-picker__option-main">
                <span className="model-picker__option-icon" aria-hidden="true">
                  <Icon name="logo" size={11} />
                </span>
                <span className="model-picker__option-label">{model}</span>
              </span>
              {value === model ? (
                <span className="model-picker__check" aria-hidden="true">
                  <Icon name="check" size={11} />
                </span>
              ) : null}
            </button>
          ))}
          {message && models.length > 0 ? <p className="model-picker__hint">{message}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
