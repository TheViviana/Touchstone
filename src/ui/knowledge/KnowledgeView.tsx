import type { MessageKey } from '@kernel';
import type {
  CitationVerifyResult,
  KnowledgeHit,
  KnowledgeService,
  KnowledgeStatus,
  PanoramaService,
} from '@services';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import type { ErrorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';
import { PanoramaPanel } from '../panorama/PanoramaPanel';
import { ErrorBanner } from '../shell/ErrorBanner';
import { SettingsShortcut } from '../settings/SettingsShortcut';
import { loadRagTopK } from '../settings/rag-prefs';
import { KnowledgeDocsSection } from './KnowledgeDocsSection';

export interface KnowledgeViewProps {
  knowledge: KnowledgeService;
  /** 组合根注入的全景服务；注入后在知识库视图提供「项目全景」入口。 */
  panorama?: PanoramaService;
  /** 点击已索引文档名时切回工作台打开对应笔记（组合根负责定位与切换路由）。 */
  onOpenDocument?: (doc: string) => void;
  /** 解析索引文档对应的笔记标签；未返回标签时按路径目录自动生成标签分组。 */
  tagsForDocument?: (doc: string) => readonly string[];
}

function formatScore(value: number | undefined): string {
  return typeof value === 'number' ? value.toFixed(3) : '—';
}

function verdictLabel(verdict: string, t: (key: MessageKey) => string): string {
  if (verdict === 'accept') return t('knowledge.verify.verdict.accept');
  if (verdict === 'partial') return t('knowledge.verify.verdict.partial');
  if (verdict === 'refuse') return t('knowledge.verify.verdict.refuse');
  return verdict;
}

/**
 * 知识库只读视图：索引健康、已索引文档与 `POST /search` 原文检索。
 * 不触发生成、不写索引；检索结果只展示桥返回的命中字段，缺分数保持「—」。
 */
export function KnowledgeView({
  knowledge,
  panorama,
  onOpenDocument,
  tagsForDocument,
}: KnowledgeViewProps) {
  const t = useT();
  const locale = useLocale();
  const [status, setStatus] = useState<KnowledgeStatus | null>(null);
  const [docs, setDocs] = useState<string[] | null>(null);
  const [loadError, setLoadError] = useState<ErrorDisplay | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<KnowledgeHit[] | null>(null);
  const [searchError, setSearchError] = useState<ErrorDisplay | null>(null);
  const [searching, setSearching] = useState(false);
  const [expand, setExpand] = useState(false);
  const [filters, setFilters] = useState(true);
  const [verifyAnswer, setVerifyAnswer] = useState('');
  const [verifyQuery, setVerifyQuery] = useState('');
  const [verifyMode, setVerifyMode] = useState<'balanced' | 'strict'>('balanced');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<CitationVerifyResult | null>(null);
  const [verifyError, setVerifyError] = useState<ErrorDisplay | null>(null);
  const [panoramaOpen, setPanoramaOpen] = useState(false);
  const searchSeq = useRef(0);
  const refreshSeq = useRef(0);

  const refresh = useCallback(async () => {
    const seq = ++refreshSeq.current;
    setLoading(true);
    setLoadError(null);
    try {
      const [nextStatus, nextDocs] = await Promise.all([knowledge.status(), knowledge.documents()]);
      // 服务切换或重复点刷新时，旧请求晚到不能覆盖新结果。
      if (refreshSeq.current !== seq) return;
      setStatus(nextStatus);
      setDocs(nextDocs);
    } catch (error) {
      if (refreshSeq.current === seq) {
        setLoadError(errorDisplay(error, t, 'knowledge.errors.loadFailed', locale));
      }
    } finally {
      if (refreshSeq.current === seq) setLoading(false);
    }
  }, [knowledge, t, locale]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function submitSearch(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (searching) return;
    const seq = ++searchSeq.current;
    setSearching(true);
    setSearchError(null);
    try {
      const next = await knowledge.search(query, { expand, filters, topK: loadRagTopK() }, locale);
      if (searchSeq.current === seq) setHits(next);
    } catch (error) {
      if (searchSeq.current === seq) {
        setSearchError(errorDisplay(error, t, 'knowledge.errors.searchFailed', locale));
      }
    } finally {
      if (searchSeq.current === seq) setSearching(false);
    }
  }

  async function submitVerify(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (verifying) return;
    setVerifying(true);
    setVerifyError(null);
    setVerifyResult(null);
    try {
      const result = await knowledge.verify(
        {
          answer: verifyAnswer,
          query: verifyQuery,
          mode: verifyMode,
        },
        locale,
      );
      setVerifyResult(result);
    } catch (error) {
      setVerifyError(errorDisplay(error, t, 'knowledge.errors.verifyFailed', locale));
    } finally {
      setVerifying(false);
    }
  }

  return (
    <section
      className="knowledge-view"
      aria-label={t('knowledge.title')}
      data-testid="knowledge-view"
    >
      <header className="knowledge-head">
        <div>
          <h2 className="card-title">{t('knowledge.title')}</h2>
          <p className="knowledge-head__hint">{t('knowledge.subtitle')}</p>
        </div>
        <div className="knowledge-head__actions">
          <SettingsShortcut page="rag" label={t('knowledge.settingsShortcut')} />
          {panorama ? (
            <button
              type="button"
              className="button"
              data-testid="toggle-panorama"
              aria-expanded={panoramaOpen}
              onClick={() => setPanoramaOpen((value) => !value)}
            >
              {panoramaOpen ? t('knowledge.panorama.hide') : t('knowledge.panorama.show')}
            </button>
          ) : null}
          <button
            type="button"
            className="button"
            onClick={() => void refresh()}
            disabled={loading}
          >
            {loading ? t('knowledge.refresh.loading') : t('knowledge.refresh.idle')}
          </button>
        </div>
      </header>

      {panorama && panoramaOpen ? <PanoramaPanel panorama={panorama} /> : null}

      {loadError ? (
        <ErrorBanner message={loadError.message} detail={loadError.detail} code={loadError.code} />
      ) : null}

      <div className="knowledge-status" data-testid="knowledge-status">
        <div className="knowledge-stat">
          <span className="knowledge-stat__label">{t('knowledge.stats.chunks')}</span>
          <span className="knowledge-stat__value">{status ? status.chunks : '—'}</span>
        </div>
        <div className="knowledge-stat">
          <span className="knowledge-stat__label">{t('knowledge.stats.drift')}</span>
          <span className="knowledge-stat__value">
            {status
              ? status.drift
                ? t('knowledge.stats.driftYes')
                : t('knowledge.stats.driftNo')
              : '—'}
          </span>
        </div>
        <div className="knowledge-stat">
          <span className="knowledge-stat__label">{t('knowledge.stats.strategy')}</span>
          <span className="knowledge-stat__value knowledge-stat__value--text">
            {status?.strategy || '—'}
          </span>
        </div>
        <div className="knowledge-stat">
          <span className="knowledge-stat__label">{t('knowledge.stats.fingerprint')}</span>
          <span className="knowledge-stat__value knowledge-stat__value--text">
            {status ? status.loadedFingerprint || status.chunksFingerprint || '—' : '—'}
          </span>
        </div>
      </div>

      <form className="knowledge-search" onSubmit={(event) => void submitSearch(event)}>
        <label className="knowledge-search__label" htmlFor="knowledge-query">
          {t('knowledge.search.label')}
        </label>
        <div className="knowledge-search__row">
          <input
            id="knowledge-query"
            className="input"
            data-testid="knowledge-search-input"
            placeholder={t('knowledge.search.placeholder')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button
            type="submit"
            className="button button--accent"
            data-testid="knowledge-search-submit"
            disabled={searching || query.trim() === ''}
          >
            {searching ? t('knowledge.search.submitting') : t('knowledge.search.submit')}
          </button>
        </div>
        <div className="knowledge-search__options">
          <label className="knowledge-search__check">
            <input
              type="checkbox"
              checked={expand}
              onChange={(event) => setExpand(event.target.checked)}
            />
            {t('knowledge.search.expand')}
          </label>
          <label className="knowledge-search__check">
            <input
              type="checkbox"
              checked={filters}
              onChange={(event) => setFilters(event.target.checked)}
            />
            {t('knowledge.search.filters')}
          </label>
        </div>
        {searchError ? (
          <ErrorBanner
            className="knowledge-search__error"
            message={searchError.message}
            detail={searchError.detail}
            code={searchError.code}
          />
        ) : null}
      </form>

      {hits !== null && (
        <div
          className="knowledge-results"
          aria-label={t('knowledge.search.resultsAria')}
          data-testid="knowledge-results"
        >
          <p className="knowledge-results__summary">
            {hits.length > 0
              ? t('knowledge.search.hitCount', { count: hits.length })
              : t('knowledge.search.noHits')}
          </p>
          <ol className="knowledge-hit-list">
            {hits.map((hit, index) => (
              <li
                key={`${hit.doc}-${hit.chunkId}-${index}`}
                className="knowledge-hit"
                data-testid="knowledge-hit"
              >
                <div className="knowledge-hit__meta">
                  {onOpenDocument ? (
                    <button
                      type="button"
                      className="knowledge-hit__doc knowledge-hit__doc-button"
                      title={t('knowledge.search.openDocTitle')}
                      onClick={() => onOpenDocument(hit.doc)}
                    >
                      {hit.doc}
                    </button>
                  ) : (
                    <span className="knowledge-hit__doc">{hit.doc}</span>
                  )}
                  {hit.section ? (
                    <span className="knowledge-hit__section">{hit.section}</span>
                  ) : null}
                  <span className="knowledge-hit__id">{hit.chunkId}</span>
                  <span className="knowledge-hit__score">
                    {t('knowledge.search.score', { score: formatScore(hit.score) })}
                  </span>
                </div>
                <p className="knowledge-hit__text">{hit.text}</p>
              </li>
            ))}
          </ol>
        </div>
      )}

      <form className="knowledge-verify" onSubmit={(event) => void submitVerify(event)}>
        <div className="knowledge-verify__head">
          <h3 className="knowledge-section-title">{t('knowledge.verify.title')}</h3>
          <span className="knowledge-head__hint">{t('knowledge.verify.hint')}</span>
        </div>
        <textarea
          id="knowledge-verify-answer"
          className="input knowledge-verify__answer"
          data-testid="knowledge-verify-answer"
          rows={3}
          placeholder={t('knowledge.verify.answerPlaceholder')}
          value={verifyAnswer}
          onChange={(event) => setVerifyAnswer(event.target.value)}
        />
        <div className="knowledge-verify__row">
          <input
            id="knowledge-verify-query"
            className="input"
            data-testid="knowledge-verify-query"
            placeholder={t('knowledge.verify.queryPlaceholder')}
            value={verifyQuery}
            onChange={(event) => setVerifyQuery(event.target.value)}
          />
          <select
            className="input input--select"
            aria-label={t('knowledge.verify.modeAria')}
            data-testid="knowledge-verify-mode"
            value={verifyMode}
            onChange={(event) => setVerifyMode(event.target.value as 'balanced' | 'strict')}
          >
            <option value="balanced">{t('knowledge.verify.modeBalanced')}</option>
            <option value="strict">{t('knowledge.verify.modeStrict')}</option>
          </select>
          <button
            type="submit"
            className="button button--accent"
            data-testid="knowledge-verify-submit"
            disabled={verifying || verifyAnswer.trim() === ''}
          >
            {verifying ? t('knowledge.verify.submitting') : t('knowledge.verify.submit')}
          </button>
        </div>
        {verifyError ? (
          <ErrorBanner
            message={verifyError.message}
            detail={verifyError.detail}
            code={verifyError.code}
          />
        ) : null}
        {verifyResult && (
          <div
            className={`knowledge-verify-result knowledge-verify-result--${verifyResult.verdict}`}
            data-testid="knowledge-verify-result"
          >
            <p className="knowledge-verify-result__summary">
              {t('knowledge.verify.summary', {
                verdict: verdictLabel(verifyResult.verdict, t),
                coverage: verifyResult.coverage_pct,
                traceable: verifyResult.traceable_count,
                total: verifyResult.total_sentences,
              })}
            </p>
            {verifyResult.message ? (
              <p className="knowledge-verify-result__message">{verifyResult.message}</p>
            ) : null}
            {verifyResult.refuse_suggested_answer ? (
              <p className="knowledge-verify-result__suggested">
                {t('knowledge.verify.suggested', {
                  suggestion: verifyResult.refuse_suggested_answer,
                })}
              </p>
            ) : null}
            {verifyResult.sentences.length > 0 && (
              <ol className="knowledge-verify-list">
                {verifyResult.sentences.map((item) => (
                  <li
                    key={`${item.idx}-${item.sentence}`}
                    className={`knowledge-verify-sentence${
                      item.traceable ? '' : ' knowledge-verify-sentence--untraceable'
                    }`}
                    data-testid="knowledge-verify-sentence"
                  >
                    <span className="knowledge-verify-sentence__badge">
                      {item.traceable
                        ? t('knowledge.verify.traceable')
                        : t('knowledge.verify.untraceable')}
                    </span>
                    <span className="knowledge-verify-sentence__text">{item.sentence}</span>
                    {item.matched?.doc ? (
                      <span className="knowledge-verify-sentence__source">
                        {item.matched.doc}
                        {item.matched.chunk_id ? `#${item.matched.chunk_id}` : ''}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </form>

      <KnowledgeDocsSection
        docs={docs}
        tagsForDocument={tagsForDocument}
        onOpenDocument={onOpenDocument}
      />
    </section>
  );
}
