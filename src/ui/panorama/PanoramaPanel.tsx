import { renderPanoramaMarkdown, type PanoramaDiff, type PanoramaSnapshot } from '@kernel';
import type { PanoramaService } from '@services';
import { useCallback, useEffect, useState } from 'react';

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error);
}

function diffSummary(diff: PanoramaDiff): string {
  if (diff.initial) {
    return `首次生成：${diff.addedNodes.length} 个节点、${diff.addedEdges.length} 条关系、${diff.addedInferences.length} 条推断`;
  }
  if (diff.empty) return '与上次快照相比没有变化';
  const parts: string[] = [];
  if (diff.addedNodes.length > 0) parts.push(`新增节点 ${diff.addedNodes.length}`);
  if (diff.removedNodes.length > 0) parts.push(`移除节点 ${diff.removedNodes.length}`);
  if (diff.changedNodes.length > 0) parts.push(`变更节点 ${diff.changedNodes.length}`);
  if (diff.addedEdges.length > 0) parts.push(`新增关系 ${diff.addedEdges.length}`);
  if (diff.removedEdges.length > 0) parts.push(`移除关系 ${diff.removedEdges.length}`);
  if (diff.changedEdges.length > 0) parts.push(`变更关系 ${diff.changedEdges.length}`);
  if (diff.addedInferences.length > 0) parts.push(`新增推断 ${diff.addedInferences.length}`);
  if (diff.removedInferences.length > 0) parts.push(`移除推断 ${diff.removedInferences.length}`);
  return `与上次快照相比：${parts.join('、')}`;
}

export interface PanoramaPanelProps {
  panorama: PanoramaService;
}

/**
 * 项目全景面板（ADR 0035）：只读已发布知识生成；事实与模型推断分栏展示，
 * 所有节点带 note_id；可重跑看结构 diff；另存为笔记写入待审核（staging + 保真基线）。
 */
export function PanoramaPanel({ panorama }: PanoramaPanelProps) {
  const [snapshot, setSnapshot] = useState<PanoramaSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [diff, setDiff] = useState<PanoramaDiff | null>(null);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setSnapshot(await panorama.load());
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [panorama]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(): Promise<void> {
    if (running) return;
    setRunning(true);
    setError('');
    setMessage('');
    try {
      const result = await panorama.run();
      setSnapshot(result.snapshot);
      setDiff(result.diff);
      setMessage('全景已生成并保存到 projects/default/ 目录');
    } catch (runError) {
      setError(errorMessage(runError));
    } finally {
      setRunning(false);
    }
  }

  async function saveAsNote(): Promise<void> {
    if (saving || !snapshot) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const note = await panorama.saveAsNote();
      setMessage(`已另存为《${note.title}》，进入待审核；请到工作台右栏审核后再进入知识库。`);
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  const nodeTitle = new Map((snapshot?.nodes ?? []).map((node) => [node.id, node.title]));
  const factEdges = (snapshot?.edges ?? []).filter((edge) => edge.origin === 'fact');
  const inferredEdges = (snapshot?.edges ?? []).filter((edge) => edge.origin === 'inferred');

  return (
    <section className="panorama-panel" aria-label="项目全景" data-testid="panorama-panel">
      <header className="panorama-panel__head">
        <div>
          <h3 className="card-title">项目全景</h3>
          <p className="knowledge-head__hint">
            只读已发布知识生成；知识库事实与模型推断分开标注，节点均带 note_id。
          </p>
        </div>
        <div className="panorama-panel__actions">
          <button
            type="button"
            className="button button--accent"
            data-testid="panorama-run"
            disabled={running || loading}
            onClick={() => void run()}
          >
            {running ? '生成中…' : snapshot ? '重新生成全景' : '生成全景'}
          </button>
          <button
            type="button"
            className="button"
            data-testid="panorama-save"
            disabled={saving || !snapshot}
            onClick={() => void saveAsNote()}
          >
            {saving ? '保存中…' : '另存为笔记'}
          </button>
        </div>
      </header>

      {error ? (
        <p className="error-banner" role="alert" data-testid="panorama-error">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="panorama-panel__message" role="status" data-testid="panorama-message">
          {message}
        </p>
      ) : null}
      {diff ? (
        <p className="panorama-panel__diff" data-testid="panorama-diff">
          差异：{diffSummary(diff)}
        </p>
      ) : null}

      {loading ? (
        <p className="empty-hint">正在读取全景…</p>
      ) : !snapshot ? (
        <p className="empty-hint" data-testid="panorama-empty">
          还没有全景：点击「生成全景」从已发布知识生成。
        </p>
      ) : (
        <>
          <p className="panorama-panel__meta" data-testid="panorama-meta">
            生成时间 {snapshot.generatedAt} · 已发布笔记 {snapshot.nodes.length} 篇 · 模型推断{' '}
            {snapshot.modelUsed ? '已启用' : '未启用'}
          </p>

          <div className="panorama-panel__section" data-testid="panorama-facts">
            <h4 className="panorama-panel__title">知识库事实</h4>
            {snapshot.nodes.length === 0 ? (
              <p className="empty-hint">暂无已发布笔记。</p>
            ) : (
              <ul className="panorama-node-list">
                {snapshot.nodes.map((node) => (
                  <li key={node.id} className="panorama-node" data-testid="panorama-node">
                    <div className="panorama-node__head">
                      <span className="panorama-node__title">{node.title}</span>
                      <span className="panorama-badge panorama-badge--fact">事实</span>
                      <code className="panorama-node__id">{node.noteId}</code>
                    </div>
                    {node.tags.length > 0 ? (
                      <p className="panorama-node__tags">标签：{node.tags.join('、')}</p>
                    ) : null}
                    {node.summary ? <p className="panorama-node__summary">{node.summary}</p> : null}
                  </li>
                ))}
              </ul>
            )}
            {factEdges.length > 0 ? (
              <ul className="panorama-edge-list" data-testid="panorama-fact-edges">
                {factEdges.map((edge) => (
                  <li key={edge.id} className="panorama-edge" data-testid="panorama-edge">
                    {nodeTitle.get(edge.from) ?? edge.from} → {nodeTitle.get(edge.to) ?? edge.to}（
                    {edge.label}）
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="panorama-panel__section" data-testid="panorama-inferred">
            <h4 className="panorama-panel__title">模型推断（非知识库事实）</h4>
            {!snapshot.modelUsed ? (
              <p className="empty-hint">未启用模型推断，以上全部为知识库事实。</p>
            ) : snapshot.inferences.length === 0 && inferredEdges.length === 0 ? (
              <p className="empty-hint">模型未给出可验证的推断。</p>
            ) : (
              <>
                <ul className="panorama-inference-list">
                  {snapshot.inferences.map((item) => (
                    <li
                      key={item.text}
                      className="panorama-inference"
                      data-testid="panorama-inference"
                    >
                      <span className="panorama-badge panorama-badge--inferred">推断</span>
                      <span>{item.text}</span>
                      <span className="panorama-inference__refs">
                        note_id：{item.noteIds.join('、')}
                      </span>
                    </li>
                  ))}
                </ul>
                {inferredEdges.length > 0 ? (
                  <ul className="panorama-edge-list">
                    {inferredEdges.map((edge) => {
                      const fromNoteId = edge.from.replace(/^note:/, '');
                      const toNoteId = edge.to.replace(/^note:/, '');
                      return (
                        <li
                          key={edge.id}
                          className="panorama-edge panorama-edge--inferred"
                          data-testid="panorama-inferred-edge"
                        >
                          {nodeTitle.get(edge.from) ?? fromNoteId} →{' '}
                          {nodeTitle.get(edge.to) ?? toNoteId}（推断：{edge.label}，note_id：
                          {fromNoteId}、{toNoteId}）
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </>
            )}
          </div>

          {snapshot.warnings.length > 0 ? (
            <div className="panorama-panel__section" data-testid="panorama-warnings">
              <h4 className="panorama-panel__title">跳过与警告</h4>
              <ul className="panorama-warning-list">
                {snapshot.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <details className="panorama-doc">
            <summary data-testid="panorama-doc-summary">查看全景文档与结构图</summary>
            <pre className="panorama-doc__body" data-testid="panorama-markdown">
              {renderPanoramaMarkdown(snapshot)}
            </pre>
          </details>
        </>
      )}
    </section>
  );
}
