import type { AppConfigValues } from '@services';
import type { ConfigFormState } from './useConfigForm';

/** 与 Rust/适配器默认值一致：RAG2 推荐索引参数（用户可手动修改或一键恢复）。 */
const INDEX_DEFAULTS = {
  ragEmbedModel: 'bge-m3-mlx-4bit',
  ragChunkMaxChars: 700,
  ragChunkMinChars: 150,
  ragChunkOverlap: 110,
  ragSectionMaxChars: 1800,
} as const;

export interface RagIndexParamsCardProps {
  config: ConfigFormState;
}

/** 检索引擎与索引参数卡片：切块/嵌入模型、召回与增强开关；从 RagPanel 拆出以控制单文件行数。 */
export function RagIndexParamsCard({ config }: RagIndexParamsCardProps) {
  const values = config.values;
  return (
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
                onChange={(event) => config.update({ ragChunkOverlap: Number(event.target.value) })}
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
  );
}
