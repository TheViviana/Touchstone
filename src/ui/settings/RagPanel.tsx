import { toTouchstoneError } from '@kernel';
import type {
  AppConfigValues,
  KnowledgeService,
  KnowledgeStatus,
  RagAdminService,
} from '@services';
import { useState } from 'react';
import { ErrorBanner } from '../shell/ErrorBanner';
import { errorHelpHandler } from '../shell/error-help';
import { RagStatusList } from './RagStatusList';
import {
  DEFAULT_RAG_TOPK,
  MAX_RAG_TOPK,
  MIN_RAG_TOPK,
  loadDirectoryTagMode,
  loadRagTopK,
  saveDirectoryTagMode,
  saveRagTopK,
} from './rag-prefs';
import type { ConfigFormState } from './useConfigForm';

export interface RagPanelProps {
  knowledge?: KnowledgeService;
  ragAdmin?: RagAdminService;
  config: ConfigFormState;
  /** 外链打开（查看帮助）；未注入时不渲染「查看帮助」按钮。 */
  onOpenExternal?: (url: string) => void;
}

/** 与 Rust/适配器默认值一致：RAG2 推荐索引参数（用户可手动修改或一键恢复）。 */
const INDEX_DEFAULTS = {
  ragEmbedModel: 'bge-m3-mlx-4bit',
  ragChunkMaxChars: 700,
  ragChunkMinChars: 150,
  ragChunkOverlap: 110,
  ragSectionMaxChars: 1800,
} as const;

/** 知识库与 RAG：连接配置、状态检测、召回条数与索引维护（类似 AnythingLLM 的工作区设置）。 */
type RagAction = 'test' | 'reload' | 'rebuild';

export function RagPanel({ knowledge, ragAdmin, config, onOpenExternal }: RagPanelProps) {
  const [status, setStatus] = useState<KnowledgeStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState<{
    message: string;
    detail: string;
    retryable: boolean;
    code: string;
    action: RagAction;
  } | null>(null);
  const [topK, setTopK] = useState(() => String(loadRagTopK()));
  const [directoryTagMode, setDirectoryTagMode] = useState(() => loadDirectoryTagMode());
  const values = config.values;

  function clearFeedback(): void {
    setMessage('');
    setFailure(null);
  }

  function recordFailure(error: unknown, message: string, action: RagAction): void {
    const mapped = toTouchstoneError(error);
    const detail =
      error instanceof Error && error.message
        ? error.message
        : typeof error === 'string'
          ? error
          : '';
    setFailure({
      message,
      detail,
      retryable: mapped.retryable === true,
      code: mapped.code,
      action,
    });
  }

  async function testConnection(): Promise<void> {
    if (!knowledge || busy) return;
    setBusy(true);
    clearFeedback();
    try {
      setStatus(await knowledge.status());
      setMessage('连接成功');
    } catch (error) {
      recordFailure(error, '连接失败', 'test');
    } finally {
      setBusy(false);
    }
  }

  async function reloadIndex(): Promise<void> {
    if (!ragAdmin || busy) return;
    setBusy(true);
    clearFeedback();
    try {
      const result = await ragAdmin.reload();
      setMessage(`索引已重载${result.loadedFp ? `（指纹 ${result.loadedFp}）` : ''}`);
      if (knowledge) setStatus(await knowledge.status());
    } catch (error) {
      recordFailure(error, '重载失败', 'reload');
    } finally {
      setBusy(false);
    }
  }

  async function rebuildIndex(): Promise<void> {
    if (!ragAdmin || busy) return;
    setBusy(true);
    clearFeedback();
    try {
      const result = await ragAdmin.rebuild();
      const detail =
        typeof result.chunks === 'number'
          ? `：${result.docs ?? 0} 篇 / ${result.chunks} 块 / ${result.dim ?? 0} 维` +
            (typeof result.rebuiltDocs === 'number' ? `（重建 ${result.rebuiltDocs} 篇）` : '') +
            (typeof result.elapsedMs === 'number' ? `，耗时 ${result.elapsedMs} ms` : '')
          : '';
      setMessage(`索引重建完成${detail}（退出码 ${result.exitCode}）`);
      if (knowledge) setStatus(await knowledge.status());
    } catch (error) {
      recordFailure(error, '重建失败', 'rebuild');
    } finally {
      setBusy(false);
    }
  }

  function changeTopK(raw: string): void {
    setTopK(raw);
    const parsed = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(parsed)) saveRagTopK(parsed);
  }

  function commitTopK(): void {
    const parsed = Number(topK);
    setTopK(
      String(
        saveRagTopK(topK.trim() !== '' && Number.isFinite(parsed) ? parsed : DEFAULT_RAG_TOPK),
      ),
    );
  }

  return (
    <div className="settings-panel" data-testid="settings-panel-rag">
      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">检索引擎与连接</h3>
          <p className="settings-card__desc">
            默认使用内置检索引擎（不依赖 RAG2 桥 / AnythingLLM）；external 仅过渡期兼容旧 8010
            桥，off 关闭检索。引擎与参数写入 config.toml，保存后重启应用生效。
          </p>
        </div>
        {config.values ? (
          <div className="settings-form-grid">
            <label className="settings-field">
              <span>检索引擎</span>
              <select
                className="input"
                aria-label="检索引擎"
                value={values?.ragEngine ?? 'builtin'}
                disabled={config.saving}
                onChange={(event) =>
                  config.update({ ragEngine: event.target.value as 'builtin' | 'external' | 'off' })
                }
              >
                <option value="builtin">内置（builtin，推荐）</option>
                <option value="external">外部 RAG2 桥（external，过渡）</option>
                <option value="off">关闭检索（off）</option>
              </select>
            </label>
            {(values?.ragEngine ?? 'builtin') === 'external' ? (
              <>
                <label className="settings-field settings-field--wide">
                  <span>RAG2 桥地址（仅 external 使用）</span>
                  <input
                    className="input"
                    aria-label="RAG2 桥地址"
                    value={values?.ragUrl ?? ''}
                    disabled={config.saving}
                    onChange={(event) => config.update({ ragUrl: event.target.value })}
                  />
                </label>
                <label className="settings-field settings-field--wide">
                  <span>索引重建脚本目录（index_build.py 所在目录）</span>
                  <input
                    className="input"
                    aria-label="索引重建脚本目录"
                    placeholder="留空表示未配置；发布重建不可用"
                    value={values?.ragToolsDir ?? ''}
                    disabled={config.saving}
                    onChange={(event) => config.update({ ragToolsDir: event.target.value })}
                  />
                </label>
                <label className="settings-field">
                  <span>Python 解释器</span>
                  <input
                    className="input"
                    aria-label="Python 解释器"
                    value={values?.ragPython ?? ''}
                    disabled={config.saving}
                    onChange={(event) => config.update({ ragPython: event.target.value })}
                  />
                </label>
              </>
            ) : (
              <p className="settings-hint settings-field--wide">
                内置引擎完全在本机运行，不读取 RAG2 桥地址、重建脚本或 Python 解释器；
                旧桥相关字段已隐藏，仅在临时切到 external 时显示。
              </p>
            )}
          </div>
        ) : (
          <p className="settings-hint">
            {config.loading ? '正在读取配置…' : config.error || '当前环境不支持读取 config.toml'}
          </p>
        )}
        {values ? (
          <div className="settings-inline-actions">
            <button
              type="button"
              className="button button--accent"
              disabled={config.saving}
              onClick={() => void config.save()}
            >
              {config.saving ? '保存中…' : '保存 RAG 配置'}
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
          <h3 className="settings-card__title">检索引擎与索引参数</h3>
          <p className="settings-card__desc">
            内置引擎使用 custom-documents 文件契约、OpenAI 兼容嵌入端点（
            {values?.llmUrl || '未配置'}
            /v1/embeddings）与本地索引；修改切块/嵌入模型或窗口参数后保存并重建索引、重启应用生效。
          </p>
        </div>
        {values ? (
          <>
            <div className="settings-form-grid">
              <label className="settings-field settings-field--wide">
                <span>嵌入模型</span>
                <input
                  className="input"
                  aria-label="RAG 嵌入模型"
                  value={values.ragEmbedModel}
                  disabled={config.saving}
                  onChange={(event) => config.update({ ragEmbedModel: event.target.value })}
                />
              </label>
              <label className="settings-field">
                <span>切块最大字符数（200–4000）</span>
                <input
                  className="input"
                  type="number"
                  min={200}
                  max={4000}
                  aria-label="切块最大字符数"
                  value={values.ragChunkMaxChars}
                  disabled={config.saving}
                  onChange={(event) =>
                    config.update({ ragChunkMaxChars: Number(event.target.value) })
                  }
                />
              </label>
              <label className="settings-field">
                <span>切块最小字符数（20–2000）</span>
                <input
                  className="input"
                  type="number"
                  min={20}
                  max={2000}
                  aria-label="切块最小字符数"
                  value={values.ragChunkMinChars}
                  disabled={config.saving}
                  onChange={(event) =>
                    config.update({ ragChunkMinChars: Number(event.target.value) })
                  }
                />
              </label>
              <label className="settings-field">
                <span>切块重叠字符数（0–1000）</span>
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={1000}
                  aria-label="切块重叠字符数"
                  value={values.ragChunkOverlap}
                  disabled={config.saving}
                  onChange={(event) =>
                    config.update({ ragChunkOverlap: Number(event.target.value) })
                  }
                />
              </label>
              <label className="settings-field">
                <span>分段最大字符数（400–8000）</span>
                <input
                  className="input"
                  type="number"
                  min={400}
                  max={8000}
                  aria-label="分段最大字符数"
                  value={values.ragSectionMaxChars}
                  disabled={config.saving}
                  onChange={(event) =>
                    config.update({ ragSectionMaxChars: Number(event.target.value) })
                  }
                />
              </label>
              <label className="settings-field">
                <span>召回块数上限（1–50）</span>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={50}
                  aria-label="召回块数上限"
                  value={values.ragTopn}
                  disabled={config.saving}
                  onChange={(event) => config.update({ ragTopn: Number(event.target.value) })}
                />
              </label>
              <label className="settings-field">
                <span>候选池大小（1–200）</span>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={200}
                  aria-label="候选池大小"
                  value={values.ragPool}
                  disabled={config.saving}
                  onChange={(event) => config.update({ ragPool: Number(event.target.value) })}
                />
              </label>
              <label className="settings-field">
                <span>相关度阈值（0–1，0 表示不启用）</span>
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  aria-label="相关度阈值"
                  value={values.ragMinScore}
                  disabled={config.saving}
                  onChange={(event) => config.update({ ragMinScore: Number(event.target.value) })}
                />
              </label>
              <label className="settings-field">
                <span>启用重排（失败自动回退 RRF）</span>
                <input
                  type="checkbox"
                  aria-label="启用重排"
                  checked={values.ragRerank}
                  disabled={config.saving}
                  onChange={(event) => config.update({ ragRerank: event.target.checked })}
                />
              </label>
              <label className="settings-field">
                <span>重排模型</span>
                <input
                  className="input"
                  aria-label="重排模型"
                  value={values.ragRerankModel}
                  disabled={config.saving}
                  onChange={(event) => config.update({ ragRerankModel: event.target.value })}
                />
              </label>
              <label className="settings-field">
                <span>上下文检索（索引前附加 ≤60 字上下文，改动会触发全量重建）</span>
                <select
                  className="input input--select"
                  aria-label="上下文检索"
                  value={values.ragContextual}
                  disabled={config.saving}
                  onChange={(event) =>
                    config.update({
                      ragContextual: event.target.value as AppConfigValues['ragContextual'],
                    })
                  }
                >
                  <option value="off">关闭（默认）</option>
                  <option value="deterministic">确定性上下文</option>
                  <option value="model">模型生成（失败自动降级）</option>
                </select>
              </label>
              <label className="settings-field">
                <span>引用核验（核验结果只作提示或禁止写入待验证）</span>
                <select
                  className="input input--select"
                  aria-label="引用核验"
                  value={values.ragSelfCheck}
                  disabled={config.saving}
                  onChange={(event) =>
                    config.update({
                      ragSelfCheck: event.target.value as AppConfigValues['ragSelfCheck'],
                    })
                  }
                >
                  <option value="off">关闭（默认）</option>
                  <option value="advisory">仅提示与打标</option>
                  <option value="blocking">核验失败禁止写入待验证</option>
                </select>
              </label>
              <label className="settings-field">
                <span>长期回忆召回方式（vector 失败自动回退关键词）</span>
                <select
                  className="input input--select"
                  aria-label="长期回忆召回方式"
                  value={values.assistantMemory}
                  disabled={config.saving}
                  onChange={(event) =>
                    config.update({
                      assistantMemory: event.target.value as AppConfigValues['assistantMemory'],
                    })
                  }
                >
                  <option value="off">关闭</option>
                  <option value="keyword">关键词（默认）</option>
                  <option value="vector">向量召回</option>
                </select>
              </label>
              <label className="settings-field">
                <span>本地隐私网关（出网前遮蔽邮箱、手机号、IPv4 与密钥形态串）</span>
                <input
                  type="checkbox"
                  aria-label="启用本地隐私网关"
                  checked={values.privacyRedact}
                  disabled={config.saving}
                  onChange={(event) => config.update({ privacyRedact: event.target.checked })}
                />
              </label>
              <label className="settings-field">
                <span>受控工具调用（只开放内置只读工具，每次执行前需确认）</span>
                <input
                  type="checkbox"
                  aria-label="启用受控工具调用"
                  checked={values.agentTools}
                  disabled={config.saving}
                  onChange={(event) => config.update({ agentTools: event.target.checked })}
                />
              </label>
            </div>
            <div className="settings-inline-actions">
              <button
                type="button"
                className="button button--ghost"
                data-testid="rag-reset-defaults"
                disabled={config.saving}
                onClick={() => config.update(INDEX_DEFAULTS)}
              >
                恢复推荐值
              </button>
              <button
                type="button"
                className="button button--accent"
                disabled={config.saving}
                onClick={() => void config.save()}
              >
                {config.saving ? '保存中…' : '保存索引配置'}
              </button>
            </div>
          </>
        ) : null}
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">索引状态与维护</h3>
          <p className="settings-card__desc">
            检测当前检索引擎；内置引擎重建会扫描已发布文档、调用嵌入端点并原子提交本地索引（ADR
            0045）。
          </p>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--ghost"
            data-testid="rag-test-connection"
            disabled={!knowledge || busy}
            onClick={() => void testConnection()}
          >
            {busy ? '处理中…' : '测试连接'}
          </button>
          {ragAdmin ? (
            <>
              <button
                type="button"
                className="button button--ghost"
                data-testid="rag-reload"
                disabled={busy}
                onClick={() => void reloadIndex()}
              >
                重载索引
              </button>
              <button
                type="button"
                className="button button--ghost"
                data-testid="rag-rebuild"
                disabled={busy}
                onClick={() => void rebuildIndex()}
              >
                重建索引
              </button>
            </>
          ) : null}
        </div>
        {status ? <RagStatusList status={status} /> : null}
        {message ? (
          <p className="settings-hint settings-message" role="status" data-testid="rag-message">
            {message}
          </p>
        ) : null}
        {failure ? (
          <ErrorBanner
            message={failure.message}
            code={failure.code}
            detail={failure.detail}
            retryable={failure.retryable}
            className="settings-message"
            onHelp={errorHelpHandler(failure.code, onOpenExternal)}
            onRetry={
              failure.action === 'test'
                ? () => void testConnection()
                : failure.action === 'reload'
                  ? () => void reloadIndex()
                  : () => void rebuildIndex()
            }
          />
        ) : null}
        {!knowledge ? <p className="settings-hint">当前环境未注入知识库服务。</p> : null}
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">检索与知识库展示偏好</h3>
          <p className="settings-card__desc">
            知识库每次检索都会读取默认召回条数；没有显式标签的文章按目录自动分组。
          </p>
        </div>
        <div className="settings-form-grid">
          <label className="settings-field settings-field--narrow">
            <span>
              默认召回条数（{MIN_RAG_TOPK}–{MAX_RAG_TOPK}）
            </span>
            <input
              className="input"
              type="number"
              min={MIN_RAG_TOPK}
              max={MAX_RAG_TOPK}
              aria-label="默认召回条数"
              value={topK}
              onChange={(event) => changeTopK(event.target.value)}
              onBlur={commitTopK}
            />
          </label>
          <label className="settings-field settings-field--narrow">
            <span>目录自动标签</span>
            <select
              className="input"
              aria-label="目录自动标签"
              value={directoryTagMode}
              onChange={(event) =>
                setDirectoryTagMode(
                  saveDirectoryTagMode(event.target.value === 'full' ? 'full' : 'leaf'),
                )
              }
            >
              <option value="leaf">末级目录（推荐）</option>
              <option value="full">完整目录路径</option>
            </select>
          </label>
        </div>
      </section>
    </div>
  );
}
