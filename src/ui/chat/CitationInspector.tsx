import type { AskCitation } from '@services';

export interface CitationInspectorProps {
  citation: AskCitation | null;
  onOpenNote(noteId: string): void;
  /** 顶栏右栏按钮折叠时整卡隐藏，不参与栅格。 */
  hidden?: boolean;
}

function field(label: string, value: string | number | null | undefined) {
  return (
    <div className="citation-inspector__field">
      <dt>{label}</dt>
      <dd>{value === null || value === undefined || value === '' ? '—' : value}</dd>
    </div>
  );
}

/** 引用检查器：只展示事实，历史文档与未定位片段都显式标注。 */
export function CitationInspector({ citation, onOpenNote, hidden }: CitationInspectorProps) {
  return (
    <aside
      className="citation-inspector"
      hidden={hidden}
      aria-label="引用详情"
      data-testid="citation-inspector"
    >
      <h2 className="card-title">引用</h2>
      {!citation ? (
        <p className="empty-hint">点选答案里的引用编号，这里显示标题、章节、块 ID 与原文。</p>
      ) : (
        <>
          <dl className="citation-inspector__facts">
            {field('标题', citation.doc)}
            {field('章节', citation.section)}
            {field('块 ID', citation.chunkId)}
            {field('重排分', citation.rrScore === undefined ? null : citation.rrScore.toFixed(3))}
          </dl>
          {citation.historical ? (
            <p className="citation-inspector__notice">历史文档，无对应笔记</p>
          ) : (
            <button
              type="button"
              className="button"
              data-testid="citation-open"
              onClick={() => onOpenNote(citation.noteId!)}
            >
              打开笔记
            </button>
          )}
          {citation.stale && (
            <p className="citation-inspector__notice">正文已改动，当前展示基于旧版本</p>
          )}
          <div className="citation-inspector__snippet">
            <h3 className="citation-inspector__snippet-title">原文</h3>
            {citation.snippet ? (
              <pre className="citation-inspector__pre">{citation.text ?? '—'}</pre>
            ) : (
              <p className="empty-hint">
                原文未定位：{citation.text ?? '桥未返回片段内容，仅能核对元数据。'}
              </p>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
