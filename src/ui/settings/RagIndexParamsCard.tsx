import type { AppConfigValues } from '@services';
import { useT } from '../i18n/locale-context';
import { SettingsCard } from './SettingsCard';
import { SettingsNumberInput } from './SettingsNumberInput';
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

/** 高级索引参数：直接展示，按切块/嵌入与重排/检索与上下文/安全与隐私分组；保存与重启由页面统一提示。 */
export function RagIndexParamsCard({ config }: RagIndexParamsCardProps) {
  const t = useT();
  const values = config.values;
  return (
    <SettingsCard
      anchor="card-rag-params"
      testId="settings-card-rag-params"
      title={t('settings.rag.params.advancedTitle')}
      desc={t('settings.rag.params.advancedDesc')}
      effect="restart"
    >
      {values ? (
        <>
          <div className="settings-params-grid">
            <fieldset className="settings-fieldset">
              <legend className="settings-fieldset__legend">
                {t('settings.rag.params.group.chunking')}
              </legend>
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
                  <SettingsNumberInput
                    min={200}
                    max={4000}
                    ariaLabel={t('settings.rag.params.chunkMaxAria')}
                    value={values.ragChunkMaxChars}
                    disabled={config.saving}
                    onChange={(ragChunkMaxChars) => config.update({ ragChunkMaxChars })}
                  />
                </label>
                <label className="settings-field">
                  <span>{t('settings.rag.params.chunkMin')}</span>
                  <SettingsNumberInput
                    min={20}
                    max={2000}
                    ariaLabel={t('settings.rag.params.chunkMinAria')}
                    value={values.ragChunkMinChars}
                    disabled={config.saving}
                    onChange={(ragChunkMinChars) => config.update({ ragChunkMinChars })}
                  />
                </label>
                <label className="settings-field">
                  <span>{t('settings.rag.params.chunkOverlap')}</span>
                  <SettingsNumberInput
                    min={0}
                    max={1000}
                    ariaLabel={t('settings.rag.params.chunkOverlapAria')}
                    value={values.ragChunkOverlap}
                    disabled={config.saving}
                    onChange={(ragChunkOverlap) => config.update({ ragChunkOverlap })}
                  />
                </label>
                <label className="settings-field">
                  <span>{t('settings.rag.params.sectionMax')}</span>
                  <SettingsNumberInput
                    min={400}
                    max={8000}
                    ariaLabel={t('settings.rag.params.sectionMaxAria')}
                    value={values.ragSectionMaxChars}
                    disabled={config.saving}
                    onChange={(ragSectionMaxChars) => config.update({ ragSectionMaxChars })}
                  />
                </label>
              </div>
            </fieldset>

            <fieldset className="settings-fieldset">
              <legend className="settings-fieldset__legend">
                {t('settings.rag.params.group.embedding')}
              </legend>
              <div className="settings-form-grid">
                <label className="settings-switch settings-field--wide">
                  <input
                    type="checkbox"
                    aria-label={t('settings.rag.params.rerankAria')}
                    checked={values.ragRerank}
                    disabled={config.saving}
                    onChange={(event) => config.update({ ragRerank: event.target.checked })}
                  />
                  <span>
                    <span className="settings-switch__title">
                      {t('settings.rag.params.rerank')}
                    </span>
                    <span className="settings-switch__desc">
                      {t('settings.rag.params.rerankDesc')}
                    </span>
                  </span>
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
                <label className="settings-field settings-field--wide">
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
                  <small className="settings-hint">{t('settings.rag.params.contextualDesc')}</small>
                </label>
              </div>
            </fieldset>

            <fieldset className="settings-fieldset">
              <legend className="settings-fieldset__legend">
                {t('settings.rag.params.group.retrieval')}
              </legend>
              <div className="settings-form-grid">
                <label className="settings-field">
                  <span>{t('settings.rag.params.recallCap')}</span>
                  <SettingsNumberInput
                    min={1}
                    max={50}
                    ariaLabel={t('settings.rag.params.recallCapAria')}
                    value={values.ragTopn}
                    disabled={config.saving}
                    onChange={(ragTopn) => config.update({ ragTopn })}
                  />
                </label>
                <label className="settings-field">
                  <span>{t('settings.rag.params.pool')}</span>
                  <SettingsNumberInput
                    min={1}
                    max={200}
                    ariaLabel={t('settings.rag.params.poolAria')}
                    value={values.ragPool}
                    disabled={config.saving}
                    onChange={(ragPool) => config.update({ ragPool })}
                  />
                </label>
                <label className="settings-field">
                  <span>{t('settings.rag.params.minScore')}</span>
                  <SettingsNumberInput
                    min={0}
                    max={1}
                    step={0.05}
                    ariaLabel={t('settings.rag.params.minScoreAria')}
                    value={values.ragMinScore}
                    disabled={config.saving}
                    onChange={(ragMinScore) => config.update({ ragMinScore })}
                  />
                </label>
                <label className="settings-field settings-field--wide">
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
                  <small className="settings-hint">{t('settings.rag.params.memoryDesc')}</small>
                </label>
              </div>
            </fieldset>

            <fieldset className="settings-fieldset">
              <legend className="settings-fieldset__legend">
                {t('settings.rag.params.group.safety')}
              </legend>
              <div className="settings-form-grid">
                <label className="settings-field settings-field--wide">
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
                  <small className="settings-hint">{t('settings.rag.params.selfCheckDesc')}</small>
                </label>
                <label className="settings-switch settings-field--wide">
                  <input
                    type="checkbox"
                    aria-label={t('settings.rag.params.privacyAria')}
                    checked={values.privacyRedact}
                    disabled={config.saving}
                    onChange={(event) => config.update({ privacyRedact: event.target.checked })}
                  />
                  <span>
                    <span className="settings-switch__title">
                      {t('settings.rag.params.privacy')}
                    </span>
                    <span className="settings-switch__desc">
                      {t('settings.rag.params.privacyDesc')}
                    </span>
                  </span>
                </label>
                <label className="settings-switch settings-field--wide">
                  <input
                    type="checkbox"
                    aria-label={t('settings.rag.params.toolsAria')}
                    checked={values.agentTools}
                    disabled={config.saving}
                    onChange={(event) => config.update({ agentTools: event.target.checked })}
                  />
                  <span>
                    <span className="settings-switch__title">{t('settings.rag.params.tools')}</span>
                    <span className="settings-switch__desc">
                      {t('settings.rag.params.toolsDesc')}
                    </span>
                  </span>
                </label>
              </div>
            </fieldset>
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
          </div>
        </>
      ) : null}
    </SettingsCard>
  );
}
