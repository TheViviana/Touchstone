import type { DiagnosticsService, SettingsService } from '@services';
import { TRANSLATE_LANGUAGES, type TranslateLanguage } from '@kernel';
import { useEffect, useRef, useState } from 'react';
import { useTranslateSettings } from '../reading/translate-settings';
import { useChatPrefsForm } from './chat-prefs-form';
import {
  MODEL_PROVIDERS,
  detectModelProvider,
  normalizeBaseUrl,
  pickDefaultModel,
} from './model-providers';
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

/** 模型与翻译：提供商/模型自动发现（对齐 AnythingLLM）、本地 Key、生成参数、翻译与连通性检测。 */
export function ModelsPanel({ settings, diagnostics, config }: ModelsPanelProps) {
  const [translateState, updateTranslate] = useTranslateSettings();
  const key = useSecretKey(settings, 'llm');
  const [probeBusy, setProbeBusy] = useState(false);
  const [probeMessage, setProbeMessage] = useState('');
  const [modelsBusy, setModelsBusy] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [modelsMessage, setModelsMessage] = useState('');
  const fetchedForRef = useRef('');
  const chatPrefs = useChatPrefsForm();
  const values = config.values;
  const provider = values ? detectModelProvider(values.llmUrl) : MODEL_PROVIDERS[0]!;
  const providerLabel =
    provider.id === 'omlx' ? 'oMLX API Key' : `${provider.label.replace(/（.*）/, '')} API Key`;
  const aiDisabled = settings !== undefined && key.status !== 'configured';

  async function fetchModels(): Promise<void> {
    if (modelsBusy) return;
    if (!settings?.listLlmModels) {
      setModelsMessage('当前环境未提供模型发现接口，请检查应用装配');
      return;
    }
    setModelsBusy(true);
    setModelsMessage('');
    try {
      const list = await settings.listLlmModels();
      setModels(list);
      const current = values?.llmModel.trim() ?? '';
      const preferred = current !== '' && list.includes(current) ? current : pickDefaultModel(list);
      if (preferred && preferred !== current) config.update({ llmModel: preferred });
      const chatModels = list.filter(
        (model) => !/(embed|rerank|whisper|tts|speech|audio|image)/i.test(model),
      );
      setModelsMessage(
        list.length > 0
          ? `可用模型：${(chatModels.length > 0 ? chatModels : list).join('、')}${
              preferred ? `；默认已选 ${preferred}` : ''
            }`
          : '当前服务未返回模型列表，请检查服务地址或改用「自动选择」',
      );
    } catch (error) {
      setModelsMessage(
        `获取模型失败：${error instanceof Error && error.message ? error.message : '无法读取 /v1/models'}`,
      );
    } finally {
      setModelsBusy(false);
    }
  }

  const llmUrl = values?.llmUrl?.trim() ?? '';
  useEffect(() => {
    if (llmUrl === '' || key.status === 'checking') return;
    if (fetchedForRef.current === `${llmUrl}|${key.status}`) return;
    fetchedForRef.current = `${llmUrl}|${key.status}`;
    void fetchModels();
    // fetchModels 在每次渲染都会重建，这里只对服务地址或 Key 就绪状态变化触发自动发现。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, llmUrl, key.status]);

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
          <h3 className="settings-card__title">模型服务与对话模型</h3>
          <p className="settings-card__desc">
            像 AnythingLLM 一样先选提供商，再自动列出模型；支持本地服务、其他 OpenAI 兼容 API
            与手动填写模型名。
          </p>
        </div>
        {settings && values ? (
          <div className="settings-form-grid">
            <label className="settings-field settings-field--wide">
              <span>模型提供商</span>
              <select
                className="input input--select"
                aria-label="模型提供商"
                value={provider.id}
                disabled={config.saving}
                onChange={(event) => {
                  const next = MODEL_PROVIDERS.find((item) => item.id === event.target.value);
                  if (next && next.baseUrl !== '') {
                    config.update({ llmUrl: next.baseUrl, llmModel: '' });
                    setModels([]);
                  }
                }}
              >
                {MODEL_PROVIDERS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
              <small className="settings-hint">{provider.hint}</small>
            </label>
            <label className="settings-field settings-field--wide">
              <span>服务地址（OpenAI 兼容 Base URL）</span>
              <input
                className="input"
                aria-label={provider.id === 'omlx' ? 'oMLX 服务地址' : '模型服务地址'}
                placeholder="http://127.0.0.1:8000 或 https://api.openai.com"
                value={values.llmUrl}
                disabled={config.saving}
                onChange={(event) => {
                  config.update({ llmUrl: event.target.value });
                  setModels([]);
                }}
                onBlur={(event) => {
                  const normalized = normalizeBaseUrl(event.target.value);
                  if (normalized !== event.target.value) config.update({ llmUrl: normalized });
                }}
              />
            </label>
            <label className="settings-field settings-field--wide">
              <span>对话模型（下拉选择；可在对话页随时切换）</span>
              <select
                className="input input--select"
                aria-label="模型"
                data-testid="model-select"
                value={values.llmModel}
                disabled={config.saving}
                onChange={(event) => config.update({ llmModel: event.target.value })}
              >
                <option value="">
                  {modelsBusy && models.length === 0
                    ? '正在读取服务端模型列表…'
                    : models.length === 0
                      ? '暂无可用模型（请检查服务地址与 Key 后点「获取可用模型」）'
                      : '自动选择首个可用对话模型（推荐）'}
                </option>
                {values.llmModel && !models.includes(values.llmModel) ? (
                  <option value={values.llmModel}>
                    {values.llmModel}（当前配置，未在列表中找到）
                  </option>
                ) : null}
                {models.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
              <small className="settings-hint" data-testid="model-options-status">
                {modelsBusy
                  ? '正在读取服务端模型列表…'
                  : modelsMessage ||
                    (models.length > 0
                      ? `已发现 ${models.length} 个模型`
                      : '打开本页会自动读取服务端模型列表并选中推荐项；也可点「获取可用模型」刷新。')}
              </small>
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
              {providerLabel}：{keyStatusLabel(key.status)}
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
                aria-label={provider.id === 'omlx' ? 'oMLX API Key' : '模型 API Key'}
                autoComplete="off"
                spellCheck={false}
                placeholder="粘贴当前模型服务的 API Key"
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
                {probeBusy ? '检测中…' : provider.id === 'omlx' ? '检测 oMLX 连接' : '检测模型连接'}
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

      <section className="settings-card" data-testid="chat-prefs-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">对话生成参数</h3>
          <p className="settings-card__desc">
            AnythingLLM 工作区 Chat Settings 的默认最优值；直连模型时立即生效，可随时手动修改。
          </p>
        </div>
        <div className="settings-form-grid">
          <label className="settings-field">
            <span>对话模式</span>
            <select
              className="input input--select"
              aria-label="对话模式"
              value={chatPrefs.draft.chatMode}
              onChange={(event) =>
                chatPrefs.setChatMode(event.target.value === 'chat' ? 'chat' : 'query')
              }
            >
              <option value="query">仅依据资料（Query，默认）</option>
              <option value="chat">允许通用对话（Chat）</option>
            </select>
          </label>
          <label className="settings-field">
            <span>单条历史消息字符上限（100–2000）</span>
            <input
              className="input"
              type="number"
              min={100}
              max={2000}
              step={50}
              aria-label="历史消息字符上限"
              value={chatPrefs.draft.historyCharLimit}
              onChange={(event) => chatPrefs.setHistoryCharLimit(Number(event.target.value))}
            />
          </label>
          <label className="settings-field">
            <span>资料上下文最大字符数（500–16000）</span>
            <input
              className="input"
              type="number"
              min={500}
              max={16000}
              step={500}
              aria-label="资料上下文最大字符数"
              value={chatPrefs.draft.maxContextChars}
              onChange={(event) => chatPrefs.setMaxContextChars(Number(event.target.value))}
            />
          </label>
          <label className="settings-field">
            <span>温度（0–2）</span>
            <input
              className="input"
              type="number"
              min={0}
              max={2}
              step={0.1}
              aria-label="对话温度"
              value={chatPrefs.draft.temperature}
              onChange={(event) => chatPrefs.setTemperature(Number(event.target.value))}
            />
          </label>
          <label className="settings-field">
            <span>最大输出 tokens</span>
            <input
              className="input"
              type="number"
              min={64}
              max={8192}
              step={64}
              aria-label="最大输出 tokens"
              value={chatPrefs.draft.maxTokens}
              onChange={(event) => chatPrefs.setMaxTokens(Number(event.target.value))}
            />
          </label>
          <label className="settings-field">
            <span>检索召回条数（topK）</span>
            <input
              className="input"
              type="number"
              min={1}
              max={20}
              aria-label="检索召回条数"
              value={chatPrefs.draft.topK}
              onChange={(event) => chatPrefs.setTopK(Number(event.target.value))}
            />
          </label>
          <label className="settings-field">
            <span>检索相似度阈值（0–1，AnythingLLM 默认 0.25）</span>
            <input
              className="input"
              type="number"
              min={0}
              max={1}
              step={0.05}
              aria-label="检索相似度阈值"
              value={chatPrefs.draft.similarityThreshold}
              onChange={(event) => chatPrefs.setSimilarityThreshold(Number(event.target.value))}
            />
          </label>
          <label className="settings-field">
            <span>对话历史轮数（2–20；RAG2 桥最多读取最近 6 条）</span>
            <input
              className="input"
              type="number"
              min={2}
              max={20}
              step={1}
              aria-label="对话历史轮数"
              value={chatPrefs.draft.historyTurns}
              onChange={(event) => chatPrefs.setHistoryTurns(Number(event.target.value))}
            />
          </label>
          <label className="settings-field settings-field--wide">
            <span>默认系统提示词（Default System Prompt；留空使用内置知识库约束）</span>
            <textarea
              className="input"
              rows={3}
              aria-label="系统提示词"
              placeholder="例如：回答尽量简洁，先给结论，再引用原文"
              value={chatPrefs.draft.systemPrompt}
              onChange={(event) => chatPrefs.setSystemPrompt(event.target.value)}
            />
          </label>
          <label className="settings-field settings-field--wide">
            <span>Query 模式提示词（留空使用内置严格约束；Chat 模式不使用）</span>
            <textarea
              className="input"
              rows={3}
              aria-label="Query 模式提示词"
              placeholder="仅依据参考资料回答，资料不足时明确说明未提及。"
              value={chatPrefs.draft.queryModePrompt}
              onChange={(event) => chatPrefs.setQueryModePrompt(event.target.value)}
            />
          </label>
          <label className="settings-field settings-field--wide">
            <span>检索不足时的拒答文案（留空恢复默认）</span>
            <input
              className="input"
              aria-label="拒答文案"
              placeholder="资料中未提及该问题的确切依据。"
              value={chatPrefs.draft.refusalResponse}
              onChange={(event) => chatPrefs.setRefusalResponse(event.target.value)}
            />
          </label>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--accent"
            data-testid="chat-prefs-save"
            disabled={!chatPrefs.dirty}
            onClick={chatPrefs.save}
          >
            保存生成参数
          </button>
          <button
            type="button"
            className="button button--ghost"
            data-testid="chat-prefs-reset"
            onClick={chatPrefs.reset}
          >
            恢复推荐默认
          </button>
          {chatPrefs.savedAt ? (
            <span className="settings-hint" role="status">
              已保存（{chatPrefs.savedAt}）
            </span>
          ) : null}
        </div>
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
