import { toTouchstoneError } from '@kernel';
import type { MessageKey } from '@kernel';
import type { KnowledgeService, KnowledgeStatus, RagAdminService } from '@services';
import { useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { errorHelpHandler } from '../shell/error-help';
import { RagIndexParamsCard } from './RagIndexParamsCard';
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

/** 知识库与 RAG：连接配置、状态检测、召回条数与索引维护（类似 AnythingLLM 的工作区设置）。 */
type RagAction = 'test' | 'reload' | 'rebuild';

export function RagPanel({ knowledge, ragAdmin, config, onOpenExternal }: RagPanelProps) {
  const t = useT();
  const locale = useLocale();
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

  function recordFailure(error: unknown, fallbackKey: MessageKey, action: RagAction): void {
    const mapped = toTouchstoneError(error);
    const display = errorDisplay(error, t, fallbackKey, locale);
    setFailure({
      message: display.message,
      detail: display.detail ?? '',
      retryable: mapped.retryable === true,
      code: display.code ?? mapped.code,
      action,
    });
  }

  async function testConnection(): Promise<void> {
    if (!knowledge || busy) return;
    setBusy(true);
    clearFeedback();
    try {
      setStatus(await knowledge.status());
      setMessage(t('settings.rag.messages.connected'));
    } catch (error) {
      recordFailure(error, 'settings.rag.messages.connectFailed', 'test');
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
      setMessage(
        result.loadedFp
          ? t('settings.rag.messages.reloadedWithFp', { fp: result.loadedFp })
          : t('settings.rag.messages.reloaded'),
      );
      if (knowledge) setStatus(await knowledge.status());
    } catch (error) {
      recordFailure(error, 'settings.rag.messages.reloadFailed', 'reload');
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
          ? t('settings.rag.messages.rebuildDetail', {
              docs: result.docs ?? 0,
              chunks: result.chunks,
              dim: result.dim ?? 0,
            }) +
            (typeof result.rebuiltDocs === 'number'
              ? t('settings.rag.messages.rebuiltDocs', { count: result.rebuiltDocs })
              : '') +
            (typeof result.elapsedMs === 'number'
              ? t('settings.rag.messages.rebuiltElapsed', { ms: result.elapsedMs })
              : '')
          : '';
      setMessage(t('settings.rag.messages.rebuildDone', { detail, code: result.exitCode }));
      if (knowledge) setStatus(await knowledge.status());
    } catch (error) {
      recordFailure(error, 'settings.rag.messages.rebuildFailed', 'rebuild');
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
          <h3 className="settings-card__title">{t('settings.rag.engine.title')}</h3>
          <p className="settings-card__desc">{t('settings.rag.engine.desc')}</p>
        </div>
        {config.values ? (
          <div className="settings-form-grid">
            <label className="settings-field">
              <span>{t('settings.rag.engine.label')}</span>
              <select
                className="input"
                aria-label={t('settings.rag.engine.label')}
                value={values?.ragEngine ?? 'builtin'}
                disabled={config.saving}
                onChange={(event) =>
                  config.update({ ragEngine: event.target.value as 'builtin' | 'external' | 'off' })
                }
              >
                <option value="builtin">{t('settings.rag.engine.option.builtin')}</option>
                <option value="external">{t('settings.rag.engine.option.external')}</option>
                <option value="off">{t('settings.rag.engine.option.off')}</option>
              </select>
            </label>
            {(values?.ragEngine ?? 'builtin') === 'external' ? (
              <>
                <label className="settings-field settings-field--wide">
                  <span>{t('settings.rag.bridgeUrlLabel')}</span>
                  <input
                    className="input"
                    aria-label={t('settings.rag.bridgeUrlAria')}
                    value={values?.ragUrl ?? ''}
                    disabled={config.saving}
                    onChange={(event) => config.update({ ragUrl: event.target.value })}
                  />
                </label>
                <label className="settings-field settings-field--wide">
                  <span>{t('settings.rag.toolsDirLabel')}</span>
                  <input
                    className="input"
                    aria-label={t('settings.rag.toolsDirAria')}
                    placeholder={t('settings.rag.toolsDirPlaceholder')}
                    value={values?.ragToolsDir ?? ''}
                    disabled={config.saving}
                    onChange={(event) => config.update({ ragToolsDir: event.target.value })}
                  />
                </label>
                <label className="settings-field">
                  <span>{t('settings.rag.pythonLabel')}</span>
                  <input
                    className="input"
                    aria-label={t('settings.rag.pythonLabel')}
                    value={values?.ragPython ?? ''}
                    disabled={config.saving}
                    onChange={(event) => config.update({ ragPython: event.target.value })}
                  />
                </label>
              </>
            ) : (
              <p className="settings-hint settings-field--wide">{t('settings.rag.builtinHint')}</p>
            )}
          </div>
        ) : (
          <p className="settings-hint">
            {config.loading
              ? t('settings.rag.loadingConfig')
              : config.error || t('settings.rag.configUnsupported')}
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
              {config.saving ? t('settings.rag.saving') : t('settings.rag.saveConfig')}
            </button>
            {config.error ? (
              <ErrorBanner
                code={config.errorCode || undefined}
                message={config.error}
                detail={config.errorDetail || undefined}
                onHelp={errorHelpHandler(config.errorCode, onOpenExternal)}
              />
            ) : null}
            {config.message ? (
              <span className="settings-hint" role="status">
                {config.message}
              </span>
            ) : null}
          </div>
        ) : null}
      </section>

      <RagIndexParamsCard config={config} />

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.rag.index.title')}</h3>
          <p className="settings-card__desc">{t('settings.rag.index.desc')}</p>
        </div>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="button button--ghost"
            data-testid="rag-test-connection"
            disabled={!knowledge || busy}
            onClick={() => void testConnection()}
          >
            {busy ? t('settings.rag.status.testing') : t('settings.rag.status.test')}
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
                {t('settings.rag.status.reload')}
              </button>
              <button
                type="button"
                className="button button--ghost"
                data-testid="rag-rebuild"
                disabled={busy}
                onClick={() => void rebuildIndex()}
              >
                {t('settings.rag.status.rebuild')}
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
        {!knowledge ? <p className="settings-hint">{t('settings.rag.noKnowledge')}</p> : null}
      </section>

      <section className="settings-card">
        <div className="settings-card__head">
          <h3 className="settings-card__title">{t('settings.rag.prefs.title')}</h3>
          <p className="settings-card__desc">{t('settings.rag.prefs.desc')}</p>
        </div>
        <div className="settings-form-grid">
          <label className="settings-field settings-field--narrow">
            <span>
              {t('settings.rag.prefs.defaultTopK', { min: MIN_RAG_TOPK, max: MAX_RAG_TOPK })}
            </span>
            <input
              className="input"
              type="number"
              min={MIN_RAG_TOPK}
              max={MAX_RAG_TOPK}
              aria-label={t('settings.rag.prefs.defaultTopKAria')}
              value={topK}
              onChange={(event) => changeTopK(event.target.value)}
              onBlur={commitTopK}
            />
          </label>
          <label className="settings-field settings-field--narrow">
            <span>{t('settings.rag.prefs.directoryTag')}</span>
            <select
              className="input"
              aria-label={t('settings.rag.prefs.directoryTag')}
              value={directoryTagMode}
              onChange={(event) =>
                setDirectoryTagMode(
                  saveDirectoryTagMode(event.target.value === 'full' ? 'full' : 'leaf'),
                )
              }
            >
              <option value="leaf">{t('settings.rag.prefs.directoryTagLeaf')}</option>
              <option value="full">{t('settings.rag.prefs.directoryTagFull')}</option>
            </select>
          </label>
        </div>
      </section>
    </div>
  );
}
