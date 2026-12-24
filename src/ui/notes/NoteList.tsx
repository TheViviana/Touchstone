import { useState } from 'react';
import type { Note, Verdict } from '@kernel';
import type { PublishStatus } from '@services';
import { publishStatusLabel } from '@services';
import { Icon } from '../shell/Icon';

interface NoteListTag {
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
  /** 折叠时整体 hidden 但保持挂载，保住滚动位置与筛选状态。 */
  hidden: boolean;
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

const TAG_PREVIEW_COUNT = 8;

interface TagFilterProps {
  tags: NoteListTag[];
  tagFilter: string | null;
  onTag: (tag: string | null) => void;
}

/** 标签筛选：默认展示前 8 个，超出可展开全部；选中的标签始终可见。 */
function TagFilter({ tags, tagFilter, onTag }: TagFilterProps) {
  const [expanded, setExpanded] = useState(false);
  const collapsible = tags.length > TAG_PREVIEW_COUNT;
  const collapsedTags = tags.slice(0, TAG_PREVIEW_COUNT);
  const selected = tagFilter ? tags.find((tag) => tag.tag === tagFilter) : undefined;
  const visibleTags =
    !collapsible || expanded
      ? tags
      : selected && !collapsedTags.includes(selected)
        ? [...collapsedTags, selected]
        : collapsedTags;

  return (
    <section className="tag-filter" aria-label="标签筛选">
      <div className="tag-filter__head">
        <span className="tag-filter__title">标签</span>
        {collapsible && (
          <button
            type="button"
            className="tag-filter__toggle"
            aria-expanded={expanded}
            aria-controls="note-tag-chips"
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? '收起标签' : `展开全部 ${tags.length} 个标签`}
          </button>
        )}
      </div>
      <div className="tag-filter__chips" id="note-tag-chips">
        <button
          type="button"
          className="chip"
          aria-pressed={tagFilter === null}
          onClick={() => onTag(null)}
        >
          全部
        </button>
        {visibleTags.map((tag) => (
          <button
            key={tag.tag}
            type="button"
            className="chip"
            aria-pressed={tagFilter === tag.tag}
            onClick={() => onTag(tagFilter === tag.tag ? null : tag.tag)}
          >
            #{tag.tag}
            <span className="tag-filter__count">{tag.count}</span>
          </button>
        ))}
      </div>
    </section>
  );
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
  hidden,
  onOpen,
  onCreate,
  onQuery,
  onTag,
}: NoteListProps) {
  const [verdictFilter, setVerdictFilter] = useState<Verdict | null>(null);
  const visibleNotes = verdictFilter
    ? notes.filter((note) => note.verdict === verdictFilter)
    : notes;
  return (
    <aside className="sidebar" aria-label="知识库" hidden={hidden}>
      <header className="sidebar-head">
        <h1 className="sidebar-title">知识库</h1>
        <div className="sidebar-head__actions">
          <button type="button" className="button button--soft" onClick={onCreate}>
            <Icon name="plus" />
            新建
          </button>
        </div>
      </header>
      <div className="sidebar-search">
        <div className="search">
          <Icon name="search" className="search__icon" size={15} />
          <input
            className="input"
            aria-label="搜索笔记"
            placeholder="搜索标题、正文或标签"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
          />
        </div>
      </div>
      <div className="stats" aria-label="知识库统计">
        <div className="stat" data-testid="stat-notes">
          <span className="stat__value">{stats.notes}</span>{' '}
          <span className="stat__label">笔记</span>
        </div>
        <div className="stat" data-testid="stat-tags">
          <span className="stat__value">{stats.tags}</span>{' '}
          <span className="stat__label">标签</span>
        </div>
        <div className="stat" data-testid="stat-verified">
          <span className="stat__value">{stats.verified}</span>{' '}
          <span className="stat__label">已验证</span>
        </div>
        <div className="stat" data-testid="stat-open">
          <span className="stat__value">{stats.open}</span>{' '}
          <span className="stat__label">待验证</span>
        </div>
      </div>
      <div className="verdict-filter" role="group" aria-label="按结论筛选">
        {(
          [
            ['all', '全部', null],
            ['supported', '支持', 'supported'],
            ['refuted', '证伪', 'refuted'],
            ['open', '待验证', 'open'],
          ] as const
        ).map(([key, label, value]) => (
          <button
            key={key}
            type="button"
            className="chip"
            aria-label={`按结论筛选：${label}`}
            data-testid={`verdict-filter-${key}`}
            aria-pressed={verdictFilter === value}
            onClick={() => setVerdictFilter(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="sidebar-scroll">
        {tags.length > 0 && <TagFilter tags={tags} tagFilter={tagFilter} onTag={onTag} />}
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
          {visibleNotes.map((note) => {
            const publish = publishStatus?.[note.id];
            return (
              <button
                key={note.id}
                data-testid="note-row"
                className={`note-item${note.id === activeId ? ' note-item--active' : ''}`}
                onClick={() => onOpen(note.id)}
              >
                <span className="note-item__head">
                  <span className="note-item__title" title={note.title || '未命名笔记'}>
                    {note.title || '未命名笔记'}
                  </span>
                </span>
                <span className="note-item__meta">
                  {STATUS_LABEL[note.status] ?? note.status} ·{' '}
                  {VERDICT_LABEL[note.verdict] ?? note.verdict}
                </span>
                {publish && (
                  <span
                    className={`note-item__publish${
                      publish === 'published'
                        ? ' note-item__publish--published'
                        : publish === 'withdrawn'
                          ? ' note-item__publish--withdrawn'
                          : ''
                    }`}
                    data-testid="note-publish"
                    title={`RAG ${publishStatusLabel(publish)}`}
                  >
                    <span className="sr-only">RAG {publishStatusLabel(publish)}</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {status === 'ready' && visibleNotes.length === 0 && (
          <div className="empty-card">
            <span className="empty-card__icon" aria-hidden="true">
              <Icon name="file-plus" />
            </span>
            <p className="empty-card__hint">
              {query
                ? '没有匹配的笔记。'
                : tagFilter && notes.length > 0 && verdictFilter
                  ? '当前标签与结论筛选下没有笔记。'
                  : tagFilter
                    ? '该标签下没有笔记。'
                    : verdictFilter
                      ? '该结论状态下没有笔记。'
                      : '还没有笔记，点「新建」开始。'}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
