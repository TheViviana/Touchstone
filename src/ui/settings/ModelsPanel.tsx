import type { DiagnosticsService, SettingsService } from '@services';
import { TRANSLATE_LANGUAGES, type TranslateLanguage } from '@kernel';
import { useState } from 'react';
import { useTranslateSettings } from '../reading/translate-settings';
import { keyStatusLabel, useSecretKey } from './useSecretKey';
import type { ConfigFormState } from './useConfigForm';

function aiHint(
  settings: SettingsService | undefined,
  status: ReturnType<typeof useSecretKey>['status'],
): string {
  if (!settings) return '复用本机 AI 端点与模型';
  if (status === 'configured') return '复用本机 AI 端点与模型';
  if (status === 'checking') return '正在检查 oMLX API Key…';
  if (status === 'error') return '无法读取本地 API Key 存储，请重新保存';
  return '需先保存 oMLX API Key 才能启用 AI 翻译';
}

export interface ModelsPanelProps {
  settings?: SettingsService;
  diagnostics?: DiagnosticsService;
  config: ConfigFormState;
}

/** 模型与翻译：oMLX 地址与本地 Key、翻译方式与目标语言、服务连通性检测。 */
export function ModelsPanel({ settings, diagnostics, config }: ModelsPanelProps) {
  const [translateState, updateTranslate] = useTranslateSettings();
  const key = useSecretKey(settings, 'llm');
  const [probeBusy, setProbeBusy] = useState(false);
  const [probeMessage, setProbeMessage] = useState('');
  const [modelsBusy, setModelsBusy] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [modelsMessage, setModelsMessage] = useState('');
  const values = config.values;
  const aiDisabled = settings !== undefined && key.status !== 'configured';

  async function fetchModels(): Promise<void> {
    if (!settings?.listLlmModels || modelsBusy) return;
    setModelsBusy(true);
    setModelsMessage('');
    try {
      const list = await settings.listLlmModels();
      setModels(list);
      setModelsMessage(
        list.length > 0 ? `可用模型：${list.join('、')}` : 'oMLX 未返回模型列表，请手动填写模型名',
      );
    } catch (error) {
      setModelsMessage(
        `获取模型失败：${error instanceof Error && error.message ? error.message : '无法读取 /v1/models'}`,
      );
    } finally {
      setModelsBusy(false);
    }
  }

  async function probe(): Promise<void> {
    if (!diagnostics || probeBusy) return;
    setProbeBusy(true);
    setProbeMessage('');
    try {
      const snapshot = await diagnostics.snapshot();
      const llm = snapshot.services.find((service) => service.id === 'llm');
      setProbeMessage(
        llm
          ? `${llm.name}：${llm.status === 'ok' ? '可用' : '不可用'} · ${llm.detail}`
          : '未找到模型状态',
      );
    } catch (error) {
      setProbeMessage(error instanceof Error ? error.message : '检测失败');
    } finally {
      setProbeBusy(false);
    }
  }

  return (
    <div className="settings-panel" data-testid="settings-panel-models">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">oMLX 服务</h3>
          <p className="settings-card__desc">模型地址与 API Key 分开保存；Key 写入本地凭据文件。</p>
        </div>
        {settings && values ? (
          <div className="settings-form-grid">
            <label className="settings-field settings-field--wide">
              <span>服务地址</span>
              <input
                className="input"
                aria-label="oMLX 服务地址"
                value={values.llmUrl}
                disabled={config.saving}
                onChange={(event) => config.update({ llmUrl: event.target.value })}
              />
            </label>
            <label className="settings-field settings-field--wide">
              <span>模型（留空自动选择首个可用对话模型）</span>
              <input
                className="input"
                aria-label="oMLX 模型"
                list="omlx-model-list"
                placeholder="留空自动从 /v1/models 选择；也可以点下方获取后手动指定"
                value={values.llmModel}
                disabled={config.saving}
                onChange={(event) => config.update({ llmModel: event.target.value })}
              />
              <datalist id="omlx-model-list">
                {models.map((model) => (
                  <option key={model} value={model} />
                ))}
              </datalist>
            </label>
          </div>
        ) : (
          <p className="settings-hint">
            {settings
              ? config.loading
                ? '正在读取配置…'
                : config.error || '暂无配置'
              : '当前环境不支持读写 config.toml'}
          </p>
        )}
        {settings ? (
          <div className="settings-key-block">
            <p className="settings-key-status" data-testid="llm-key-status">
              oMLX API Key：{keyStatusLabel(key.status)}
            </p>
            <form
              className="settings-key-form"
              onSubmit={(event) => {
                event.preventDefault();
                void key.save();
              }}
            >
              <input
                id="omlx-api-key"
                className="input"
                type="password"
                aria-label="oMLX API Key"
                autoComplete="off"
                spellCheck={false}
                placeholder="粘贴 oMLX API Key"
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
              {key.message ||
                'Key 只保存在本机应用配置目录的凭据文件中（仅当前用户可读），不会写入工作区或页面存储。'}
            </p>
          </div>
        ) : null}
        {settings || diagnostics ? (
          <div className="settings-inline-actions">
            {settings?.listLlmModels ? (
              <button
                type="button"
                className="button button--ghost"
                data-testid="omlx-fetch-models"
                disabled={modelsBusy}
                onClick={() => void fetchModels()}
              >
                {modelsBusy ? '获取中…' : '获取可用模型'}
              </button>
            ) : null}
            {diagnostics ? (
              <button
                type="button"
                className="button button--ghost"
                disabled={probeBusy}
                onClick={() => void probe()}
              >
                {probeBusy ? '检测中…' : '检测 oMLX 连接'}
              </button>
            ) : null}
            {probeMessage ? (
              <span className="settings-hint" role="status">
                {probeMessage}
              </span>
            ) : null}
            {modelsMessage ? (
              <span className="settings-hint" role="status" data-testid="omlx-models-message">
                {modelsMessage}
              </span>
            ) : null}
          </div>
        ) : null}
        {values ? (
          <div className="settings-inline-actions">
            <button
              type="button"
              className="button button--accent"
              disabled={config.saving}
              onClick={() => void config.save()}
            >
              {config.saving ? '保存中…' : '保存模型配置'}
            </button>
            {config.error ? <span className="error-banner">{config.error}</span> : null}
            {config.message ? (
              <span className="settings-hint" role="status">
                {config.message}
              </span>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">翻译</h3>
          <p className="settings-card__desc">翻译方式与目标语言改动即保存。</p>
        </div>
        <fieldset className="settings-fieldset">
          <legend className="settings-fieldset__legend">翻译方式</legend>
          <label className="settings-radio">
            <input
              type="radio"
              name="translate-mode"
              checked={translateState.mode === 'ai'}
              disabled={aiDisabled}
              onChange={() => updateTranslate({ mode: 'ai' })}
            />
            <span>
              <span className="settings-radio__title">AI 翻译</span>
              <span className="settings-radio__desc">{aiHint(settings, key.status)}</span>
            </span>
          </label>
          <label className="settings-radio">
            <input
              type="radio"
              name="translate-mode"
              checked={translateState.mode === 'online'}
              onChange={() => updateTranslate({ mode: 'online' })}
            />
            <span>
              <span className="settings-radio__title">联网翻译</span>
              <span className="settings-radio__desc">Google，失败回退 MyMemory</span>
            </span>
          </label>
        </fieldset>
        <label className="settings-field">
          <span>目标语言</span>
          <select
            aria-label="目标语言"
            className="input input--select"
            value={translateState.targetLang}
            onChange={(event) =>
              updateTranslate({ targetLang: event.target.value as TranslateLanguage })
            }
          >
            {TRANSLATE_LANGUAGES.map((language) => (
              <option key={language} value={language}>
                {language}
              </option>
            ))}
          </select>
        </label>
      </section>
    </div>
  );
}
