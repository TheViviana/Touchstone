import type { AppConfigValues } from '@services';
import { useT } from '../i18n/locale-context';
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
  const t = useT();
  const values = config.values;
  return (
    <section className="settings-card">
      <div className="settings-card__head">
        <h3 className="settings-card__title">{t('settings.rag.params.title')}</h3>
        <p className="settings-card__desc">
          {t('settings.rag.params.desc', {
            url: values?.llmUrl || t('settings.rag.params.unconfigured'),
          })}
        </p>
      </div>
      {values ? (
        <>
          <div className="settings-form-grid">
            <label className="settings-field settings-field--wide">
              <span>{t('settings.rag.params.embedModel')}</span>
              <input
                className="input"
                aria-label={t('settings.rag.params.embedModelAria')}
                value={values.ragEmbedModel}
                disabled={config.saving}
                onChange={(event) => config.update({ ragEmbedModel: event.target.value })}
              />
            </label>
            <label className="settings-field">
              <span>{t('settings.rag.params.chunkMax')}</span>
              <input
                className="input"
                type="number"
                min={200}
                max={4000}
                aria-label={t('settings.rag.params.chunkMaxAria')}
                value={values.ragChunkMaxChars}
                disabled={config.saving}
                onChange={(event) =>
                  config.update({ ragChunkMaxChars: Number(event.target.value) })
                }
              />
            </label>
            <label className="settings-field">
              <span>{t('settings.rag.params.chunkMin')}</span>
              <input
                className="input"
                type="number"
                min={20}
                max={2000}
                aria-label={t('settings.rag.params.chunkMinAria')}
                value={values.ragChunkMinChars}
                disabled={config.saving}
                onChange={(event) =>
                  config.update({ ragChunkMinChars: Number(event.target.value) })
                }
              />
            </label>
            <label className="settings-field">
              <span>{t('settings.rag.params.chunkOverlap')}</span>
              <input
                className="input"
                type="number"
                min={0}
                max={1000}
                aria-label={t('settings.rag.params.chunkOverlapAria')}
                value={values.ragChunkOverlap}
                disabled={config.saving}
                onChange={(event) => config.update({ ragChunkOverlap: Number(event.target.value) })}
              />
            </label>
            <label className="settings-field">
              <span>{t('settings.rag.params.sectionMax')}</span>
              <input
                className="input"
                type="number"
                min={400}
                max={8000}
                aria-label={t('settings.rag.params.sectionMaxAria')}
                value={values.ragSectionMaxChars}
                disabled={config.saving}
                onChange={(event) =>
                  config.update({ ragSectionMaxChars: Number(event.target.value) })
                }
              />
            </label>
            <label className="settings-field">
              <span>{t('settings.rag.params.recallCap')}</span>
              <input
                className="input"
                type="number"
                min={1}
                max={50}
                aria-label={t('settings.rag.params.recallCapAria')}
                value={values.ragTopn}
                disabled={config.saving}
                onChange={(event) => config.update({ ragTopn: Number(event.target.value) })}
              />
            </label>
            <label className="settings-field">
              <span>{t('settings.rag.params.pool')}</span>
              <input
                className="input"
                type="number"
                min={1}
                max={200}
                aria-label={t('settings.rag.params.poolAria')}
                value={values.ragPool}
                disabled={config.saving}
                onChange={(event) => config.update({ ragPool: Number(event.target.value) })}
              />
            </label>
            <label className="settings-field">
              <span>{t('settings.rag.params.minScore')}</span>
              <input
                className="input"
                type="number"
                min={0}
                max={1}
                step={0.05}
                aria-label={t('settings.rag.params.minScoreAria')}
                value={values.ragMinScore}
                disabled={config.saving}
                onChange={(event) => config.update({ ragMinScore: Number(event.target.value) })}
              />
            </label>
            <label className="settings-field">
              <span>{t('settings.rag.params.rerank')}</span>
              <input
                type="checkbox"
                aria-label={t('settings.rag.params.rerankAria')}
                checked={values.ragRerank}
                disabled={config.saving}
                onChange={(event) => config.update({ ragRerank: event.target.checked })}
              />
            </label>
            <label className="settings-field">
              <span>{t('settings.rag.params.rerankModel')}</span>
              <input
                className="input"
                aria-label={t('settings.rag.params.rerankModel')}
                value={values.ragRerankModel}
                disabled={config.saving}
                onChange={(event) => config.update({ ragRerankModel: event.target.value })}
              />
            </label>
            <label className="settings-field">
              <span>{t('settings.rag.params.contextual')}</span>
              <select
                className="input input--select"
                aria-label={t('settings.rag.params.contextualAria')}
                value={values.ragContextual}
                disabled={config.saving}
                onChange={(event) =>
                  config.update({
                    ragContextual: event.target.value as AppConfigValues['ragContextual'],
                  })
                }
              >
                <option value="off">{t('settings.rag.params.offDefault')}</option>
                <option value="deterministic">
                  {t('settings.rag.params.contextualDeterministic')}
                </option>
                <option value="model">{t('settings.rag.params.contextualModel')}</option>
              </select>
            </label>
            <label className="settings-field">
              <span>{t('settings.rag.params.selfCheck')}</span>
              <select
                className="input input--select"
                aria-label={t('settings.rag.params.selfCheckAria')}
                value={values.ragSelfCheck}
                disabled={config.saving}
                onChange={(event) =>
                  config.update({
                    ragSelfCheck: event.target.value as AppConfigValues['ragSelfCheck'],
                  })
                }
              >
                <option value="off">{t('settings.rag.params.offDefault')}</option>
                <option value="advisory">{t('settings.rag.params.selfCheckAdvisory')}</option>
                <option value="blocking">{t('settings.rag.params.selfCheckBlocking')}</option>
              </select>
            </label>
            <label className="settings-field">
              <span>{t('settings.rag.params.memory')}</span>
              <select
                className="input input--select"
                aria-label={t('settings.rag.params.memoryAria')}
                value={values.assistantMemory}
                disabled={config.saving}
                onChange={(event) =>
                  config.update({
                    assistantMemory: event.target.value as AppConfigValues['assistantMemory'],
                  })
                }
              >
                <option value="off">{t('settings.rag.params.memoryOff')}</option>
                <option value="keyword">{t('settings.rag.params.memoryKeyword')}</option>
                <option value="vector">{t('settings.rag.params.memoryVector')}</option>
              </select>
            </label>
            <label className="settings-field">
              <span>{t('settings.rag.params.privacy')}</span>
              <input
                type="checkbox"
                aria-label={t('settings.rag.params.privacyAria')}
                checked={values.privacyRedact}
                disabled={config.saving}
                onChange={(event) => config.update({ privacyRedact: event.target.checked })}
              />
            </label>
            <label className="settings-field">
              <span>{t('settings.rag.params.tools')}</span>
              <input
                type="checkbox"
                aria-label={t('settings.rag.params.toolsAria')}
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
              {t('settings.rag.params.resetDefaults')}
            </button>
            <button
              type="button"
              className="button button--accent"
              disabled={config.saving}
              onClick={() => void config.save()}
            >
              {config.saving ? t('settings.rag.saving') : t('settings.rag.params.save')}
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}
