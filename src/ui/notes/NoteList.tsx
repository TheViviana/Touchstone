import type { Note } from '@kernel';
import { excerpt } from '@kernel';
import type { PublishStatus } from '@services';
import { publishStatusLabel } from '@services';

export interface NoteListTag {
  tag: string;
  count: number;
}

export interface NoteListProps {
  notes: Note[];
  activeId: string | null;
  query: string;
  issues: { path: string; message: string }[];
  tags: NoteListTag[];
  tagFilter: string | null;
  status: 'loading' | 'ready' | 'error';
  stats: { notes: number; tags: number; verified: number; open: number };
  /** 发布记录状态（publish-log），与详情区的发布入口同源。 */
  publishStatus?: Record<string, PublishStatus>;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onQuery: (value: string) => void;
  onTag: (tag: string | null) => void;
}

const STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  cleaned: '已清洗',
  reviewed: '已审核',
  published: '已发布',
  withdrawn: '已撤回',
};

const VERDICT_LABEL: Record<string, string> = {
  supported: '支持',
  refuted: '证伪',
  open: '待验证',
};

function noteExcerpt(body: string, query: string): string {
  const plain = body
    .replace(/^---[\s\S]*?---\n?/, '')
    .replace(/[#>*`|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return excerpt(plain, query);
}

export function NoteList({
  notes,
  activeId,
  query,
  issues,
  tags,
  tagFilter,
  status,
  stats,
  publishStatus,
  onOpen,
  onCreate,
  onQuery,
  onTag,
}: NoteListProps) {
  return (
    <aside className="sidebar" aria-label="知识库">
      <div className="sidebar-head">
        <h1 className="sidebar-title">知识库</h1>
        <button className="button button--accent" onClick={onCreate}>
          新建
        </button>
      </div>
      <input
        className="input"
        aria-label="搜索笔记"
        placeholder="搜索标题、正文或标签"
        value={query}
        onChange={(event) => onQuery(event.target.value)}
      />
      <div className="stats" aria-label="知识库统计">
        <span data-testid="stat-notes">{stats.notes} 篇</span>
        <span data-testid="stat-tags">{stats.tags} 标签</span>
        <span data-testid="stat-verified">{stats.verified} 已验证</span>
        <span data-testid="stat-open">{stats.open} 待验证</span>
      </div>
      {tags.length > 0 && (
        <div className="tag-filter" aria-label="标签筛选">
          <button
            type="button"
            className={`button button--chip${tagFilter === null ? ' button--chip-active' : ''}`}
            onClick={() => onTag(null)}
          >
            全部
          </button>
          {tags.slice(0, 12).map((tag) => (
            <button
              key={tag.tag}
              type="button"
              className={`button button--chip${tagFilter === tag.tag ? ' button--chip-active' : ''}`}
              aria-pressed={tagFilter === tag.tag}
              onClick={() => onTag(tagFilter === tag.tag ? null : tag.tag)}
            >
              #{tag.tag}
              <span className="tag-filter__count">{tag.count}</span>
            </button>
          ))}
        </div>
      )}
      {issues.length > 0 && (
        <div className="error-banner" role="alert" data-testid="note-issues">
          <p>以下笔记无法解析，已跳过（不静默修复）：</p>
          <ul>
            {issues.map((issue) => (
              <li key={issue.path}>
                {issue.path}：{issue.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="note-list">
        {notes.map((note) => (
          <button
            key={note.id}
            data-testid="note-row"
            className={`note-item${note.id === activeId ? ' note-item--active' : ''}`}
            onClick={() => onOpen(note.id)}
          >
            <span className="note-item__title">{note.title || '未命名笔记'}</span>
            <span className="note-item__meta">
              {STATUS_LABEL[note.status] ?? note.status} ·{' '}
              {VERDICT_LABEL[note.verdict] ?? note.verdict}
              {note.tags.length > 0 ? ` · ${note.tags.join(' / ')}` : ''}
            </span>
            {publishStatus?.[note.id] && (
              <span className="note-item__publish" data-testid="note-publish">
                RAG {publishStatusLabel(publishStatus[note.id]!)}
              </span>
            )}
            <span className="note-item__excerpt" data-testid="note-excerpt">
              {noteExcerpt(note.body, query)}
            </span>
          </button>
        ))}
        {status === 'ready' && notes.length === 0 && (
          <p className="empty-hint">
            {query
              ? '没有匹配的笔记。'
              : tagFilter
                ? '该标签下没有笔记。'
                : '还没有笔记，点「新建」开始。'}
          </p>
        )}
      </div>
    </aside>
  );
}
