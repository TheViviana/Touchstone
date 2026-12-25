import type {
  CitationVerifyResult,
  KnowledgeHit,
  KnowledgeService,
  KnowledgeStatus,
  PanoramaService,
} from '@services';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PanoramaPanel } from '../panorama/PanoramaPanel';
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

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function formatScore(value: number | undefined): string {
  return typeof value === 'number' ? value.toFixed(3) : '—';
}

function verdictLabel(verdict: string): string {
  if (verdict === 'accept') return '通过';
  if (verdict === 'partial') return '部分未溯源';
  if (verdict === 'refuse') return '拒绝：证据不足';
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
  const [status, setStatus] = useState<KnowledgeStatus | null>(null);
  const [docs, setDocs] = useState<string[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<KnowledgeHit[] | null>(null);
  const [searchError, setSearchError] = useState('');
  const [searching, setSearching] = useState(false);
  const [expand, setExpand] = useState(false);
  const [filters, setFilters] = useState(true);
  const [verifyAnswer, setVerifyAnswer] = useState('');
  const [verifyQuery, setVerifyQuery] = useState('');
  const [verifyMode, setVerifyMode] = useState<'balanced' | 'strict'>('balanced');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<CitationVerifyResult | null>(null);
  const [verifyError, setVerifyError] = useState('');
  const [panoramaOpen, setPanoramaOpen] = useState(false);
  const searchSeq = useRef(0);
  const refreshSeq = useRef(0);

  const refresh = useCallback(async () => {
    const seq = ++refreshSeq.current;
    setLoading(true);
    setLoadError('');
    try {
      const [nextStatus, nextDocs] = await Promise.all([knowledge.status(), knowledge.documents()]);
      // 服务切换或重复点刷新时，旧请求晚到不能覆盖新结果。
      if (refreshSeq.current !== seq) return;
      setStatus(nextStatus);
      setDocs(nextDocs);
    } catch (error) {
      if (refreshSeq.current === seq) setLoadError(errorMessage(error, '无法读取知识库状态'));
    } finally {
      if (refreshSeq.current === seq) setLoading(false);
    }
  }, [knowledge]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function submitSearch(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (searching) return;
    const seq = ++searchSeq.current;
    setSearching(true);
    setSearchError('');
    try {
      const next = await knowledge.search(query, { expand, filters, topK: loadRagTopK() });
      if (searchSeq.current === seq) setHits(next);
    } catch (error) {
      if (searchSeq.current === seq) {
        setSearchError(errorMessage(error, '检索失败，请稍后重试'));
      }
    } finally {
      if (searchSeq.current === seq) setSearching(false);
    }
  }

  async function submitVerify(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (verifying) return;
    setVerifying(true);
    setVerifyError('');
    setVerifyResult(null);
    try {
      const result = await knowledge.verify({
        answer: verifyAnswer,
        query: verifyQuery,
        mode: verifyMode,
      });
      setVerifyResult(result);
    } catch (error) {
      setVerifyError(errorMessage(error, '答案校验失败，请稍后重试'));
    } finally {
      setVerifying(false);
    }
  }

  return (
    <section className="knowledge-view" aria-label="知识库" data-testid="knowledge-view">
      <header className="knowledge-head">
        <div>
          <h2 className="card-title">知识库</h2>
          <p className="knowledge-head__hint">知识库索引状态与原文检索，不调用生成模型。</p>
        </div>
        <div className="knowledge-head__actions">
          <SettingsShortcut page="rag" label="RAG 设置" />
          {panorama ? (
            <button
              type="button"
              className="button"
              data-testid="toggle-panorama"
              aria-expanded={panoramaOpen}
              onClick={() => setPanoramaOpen((value) => !value)}
            >
              {panoramaOpen ? '收起项目全景' : '项目全景'}
            </button>
          ) : null}
          <button
            type="button"
            className="button"
            onClick={() => void refresh()}
            disabled={loading}
          >
            {loading ? '刷新中…' : '刷新状态'}
          </button>
        </div>
      </header>

      {panorama && panoramaOpen ? <PanoramaPanel panorama={panorama} /> : null}

      {loadError ? (
        <p className="error-banner" role="alert">
          {loadError}
        </p>
      ) : null}

      <div className="knowledge-status" data-testid="knowledge-status">
        <div className="knowledge-stat">
          <span className="knowledge-stat__label">索引块数</span>
          <span className="knowledge-stat__value">{status ? status.chunks : '—'}</span>
        </div>
        <div className="knowledge-stat">
          <span className="knowledge-stat__label">索引漂移</span>
          <span className="knowledge-stat__value">
            {status ? (status.drift ? '有漂移' : '无漂移') : '—'}
          </span>
        </div>
        <div className="knowledge-stat">
          <span className="knowledge-stat__label">检索策略</span>
          <span className="knowledge-stat__value knowledge-stat__value--text">
            {status?.strategy || '—'}
          </span>
        </div>
        <div className="knowledge-stat">
          <span className="knowledge-stat__label">索引指纹</span>
          <span className="knowledge-stat__value knowledge-stat__value--text">
            {status ? status.loadedFingerprint || status.chunksFingerprint || '—' : '—'}
          </span>
        </div>
      </div>

      <form className="knowledge-search" onSubmit={(event) => void submitSearch(event)}>
        <label className="knowledge-search__label" htmlFor="knowledge-query">
          检索原文
        </label>
        <div className="knowledge-search__row">
          <input
            id="knowledge-query"
            className="input"
            data-testid="knowledge-search-input"
            placeholder="输入关键词或问题，例如：git rebase 和 merge 的区别"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button
            type="submit"
            className="button button--accent"
            data-testid="knowledge-search-submit"
            disabled={searching || query.trim() === ''}
          >
            {searching ? '检索中…' : '检索'}
          </button>
        </div>
        <div className="knowledge-search__options">
          <label className="knowledge-search__check">
            <input
              type="checkbox"
              checked={expand}
              onChange={(event) => setExpand(event.target.checked)}
            />
            近邻扩展
          </label>
          <label className="knowledge-search__check">
            <input
              type="checkbox"
              checked={filters}
              onChange={(event) => setFilters(event.target.checked)}
            />
            桥内过滤
          </label>
        </div>
        {searchError ? (
          <p className="error-banner knowledge-search__error" role="alert">
            {searchError}
          </p>
        ) : null}
      </form>

      {hits !== null && (
        <div className="knowledge-results" aria-label="检索结果" data-testid="knowledge-results">
          <p className="knowledge-results__summary">
            {hits.length > 0 ? `命中 ${hits.length} 个知识块` : '没有命中：换个关键词再试'}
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
                      title="打开对应笔记原文"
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
                  <span className="knowledge-hit__score">分数 {formatScore(hit.score)}</span>
                </div>
                <p className="knowledge-hit__text">{hit.text}</p>
              </li>
            ))}
          </ol>
        </div>
      )}

      <form className="knowledge-verify" onSubmit={(event) => void submitVerify(event)}>
        <div className="knowledge-verify__head">
          <h3 className="knowledge-section-title">答案溯源校验</h3>
          <span className="knowledge-head__hint">调用 /verify 做逐句原文比对，不调用模型</span>
        </div>
        <textarea
          id="knowledge-verify-answer"
          className="input knowledge-verify__answer"
          data-testid="knowledge-verify-answer"
          rows={3}
          placeholder="粘贴待校验的回答，例如：git rebase 会重写提交历史。"
          value={verifyAnswer}
          onChange={(event) => setVerifyAnswer(event.target.value)}
        />
        <div className="knowledge-verify__row">
          <input
            id="knowledge-verify-query"
            className="input"
            data-testid="knowledge-verify-query"
            placeholder="原问题（可选，用于先检索命中）"
            value={verifyQuery}
            onChange={(event) => setVerifyQuery(event.target.value)}
          />
          <select
            className="input input--select"
            aria-label="校验模式"
            data-testid="knowledge-verify-mode"
            value={verifyMode}
            onChange={(event) => setVerifyMode(event.target.value as 'balanced' | 'strict')}
          >
            <option value="balanced">balanced（宽松）</option>
            <option value="strict">strict（严格）</option>
          </select>
          <button
            type="submit"
            className="button button--accent"
            data-testid="knowledge-verify-submit"
            disabled={verifying || verifyAnswer.trim() === ''}
          >
            {verifying ? '校验中…' : '校验'}
          </button>
        </div>
        {verifyError ? (
          <p className="error-banner" role="alert">
            {verifyError}
          </p>
        ) : null}
        {verifyResult && (
          <div
            className={`knowledge-verify-result knowledge-verify-result--${verifyResult.verdict}`}
            data-testid="knowledge-verify-result"
          >
            <p className="knowledge-verify-result__summary">
              判定：{verdictLabel(verifyResult.verdict)} · 覆盖 {verifyResult.coverage_pct}%（
              {verifyResult.traceable_count}/{verifyResult.total_sentences} 句）
            </p>
            {verifyResult.message ? (
              <p className="knowledge-verify-result__message">{verifyResult.message}</p>
            ) : null}
            {verifyResult.refuse_suggested_answer ? (
              <p className="knowledge-verify-result__suggested">
                建议：{verifyResult.refuse_suggested_answer}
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
                      {item.traceable ? '可溯源' : '未溯源'}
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
