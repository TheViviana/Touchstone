import { useState } from 'react';
import { fnv1a64, isPendingSync } from '@kernel';
import type { MessageKey, Note, SyncState, Verdict } from '@kernel';
import type { PublishStatus, VerdictRecord } from '@services';
import { useLocale, useT } from '../i18n/locale-context';
import { Icon } from '../shell/Icon';
import { statusLabel, syncLabel, verdictLabel } from '../workspace-meta';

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
  /** 派生同步状态（ADR 0103）；注入时显示同步标记与「只看待同步」筛选。 */
  syncStates?: Record<string, SyncState>;
  /** 结论记录（verdicts/records.json），「待验证」筛选下显示理由记录状态与等待时长。 */
  verdictRecords?: Record<string, VerdictRecord>;
  /** 折叠时整体 hidden 但保持挂载，保住滚动位置与筛选状态。 */
  hidden: boolean;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onQuery: (value: string) => void;
  onTag: (tag: string | null) => void;
}

const TAG_PREVIEW_COUNT = 8;
const DAY_MS = 86_400_000;

export type VerdictReasonState = 'missing' | 'recorded' | 'stale';

const REASON_KEYS: Record<VerdictReasonState, MessageKey> = {
  missing: 'workspace.noteList.reason.missing',
  recorded: 'workspace.noteList.reason.recorded',
  stale: 'workspace.noteList.reason.stale',
};

const PUBLISH_LABEL_KEYS: Record<PublishStatus, MessageKey> = {
  published: 'workspace.status.published',
  withdrawn: 'workspace.status.withdrawn',
  failed: 'workspace.publishStatus.failed',
};

const VERDICT_FILTERS: ReadonlyArray<readonly [string, MessageKey, Verdict | null]> = [
  ['all', 'workspace.noteList.all', null],
  ['supported', 'workspace.verdict.supported', 'supported'],
  ['refuted', 'workspace.verdict.refuted', 'refuted'],
  ['open', 'workspace.verdict.open', 'open'],
];

type Translate = (key: MessageKey, params?: Readonly<Record<string, string | number>>) => string;

/** 待验证队列的理由记录状态：未记录 / 已记录 / 正文变动导致理由已过期。 */
export function verdictReasonState(
  note: Note,
  record: VerdictRecord | undefined,
): VerdictReasonState {
  if (!record || (record.reason === '' && record.evidence.length === 0)) return 'missing';
  const stale = Boolean(record.noteHash && fnv1a64(note.body) !== record.noteHash);
  return stale ? 'stale' : 'recorded';
}

/** 队列等待时长的起点：优先取最近一次结论记录时间，没有记录则取笔记更新时间；非法时间排最后。 */
export function verdictQueueTime(note: Note, record: VerdictRecord | undefined): number {
  const ms = Date.parse(record?.updatedAt || note.updatedAt);
  return Number.isFinite(ms) ? ms : Number.MAX_SAFE_INTEGER;
}

export function verdictWaitDays(
  note: Note,
  record: VerdictRecord | undefined,
  now: number,
): number | null {
  const time = verdictQueueTime(note, record);
  if (time === Number.MAX_SAFE_INTEGER) return null;
  return Math.max(0, Math.floor((now - time) / DAY_MS));
}

function openQueueLabel(
  note: Note,
  record: VerdictRecord | undefined,
  now: number,
  t: Translate,
): { state: VerdictReasonState; text: string } | null {
  const state = verdictReasonState(note, record);
  const days = verdictWaitDays(note, record, now);
  const stateText = t(REASON_KEYS[state]);
  const text =
    days === null
      ? stateText
      : t('workspace.noteList.queueWithWait', { state: stateText, count: days });
  return { state, text };
}

interface TagFilterProps {
  tags: NoteListTag[];
  tagFilter: string | null;
  onTag: (tag: string | null) => void;
}

/** 标签筛选：默认展示前 8 个，超出可展开全部；选中的标签始终可见。 */
function TagFilter({ tags, tagFilter, onTag }: TagFilterProps) {
  const t = useT();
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
    <section className="tag-filter" aria-label={t('workspace.noteList.tagFilterAria')}>
      <div className="tag-filter__head">
        <span className="tag-filter__title">{t('workspace.noteList.tagsTitle')}</span>
        {collapsible && (
          <button
            type="button"
            className="tag-filter__toggle"
            aria-expanded={expanded}
            aria-controls="note-tag-chips"
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded
              ? t('workspace.noteList.collapseTags')
              : t('workspace.noteList.expandTags', { count: tags.length })}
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
          {t('workspace.noteList.all')}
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
  syncStates,
  verdictRecords,
  hidden,
  onOpen,
  onCreate,
  onQuery,
  onTag,
}: NoteListProps) {
  const t = useT();
  const locale = useLocale();
  const [verdictFilter, setVerdictFilter] = useState<Verdict | null>(null);
  const [syncOnly, setSyncOnly] = useState(false);
  const verdictFiltered = verdictFilter
    ? notes.filter((note) => note.verdict === verdictFilter)
    : notes;
  const filteredNotes =
    syncOnly && syncStates
      ? verdictFiltered.filter((note) => {
          const state = syncStates[note.id];
          return state ? isPendingSync(state) : false;
        })
      : verdictFiltered;
  // 「待验证」筛选即处理队列：等待最久（记录/更新时间最早）排最前，未记录理由的也一并可见。
  const visibleNotes =
    verdictFilter === 'open'
      ? [...filteredNotes].sort(
          (a, b) =>
            verdictQueueTime(a, verdictRecords?.[a.id]) -
            verdictQueueTime(b, verdictRecords?.[b.id]),
        )
      : filteredNotes;
  const now = Date.now();
  const untitled = t('workspace.untitledNote');
  return (
    <aside className="sidebar" aria-label={t('shell.leftNav.knowledge')} hidden={hidden}>
      <header className="sidebar-head">
        <h1 className="sidebar-title">{t('shell.leftNav.knowledge')}</h1>
        <div className="sidebar-head__actions">
          <button type="button" className="button button--soft" onClick={onCreate}>
            <Icon name="plus" />
            {t('workspace.noteList.new')}
          </button>
        </div>
      </header>
      <div className="sidebar-search">
        <div className="search">
          <Icon name="search" className="search__icon" size={15} />
          <input
            className="input"
            aria-label={t('workspace.noteList.searchAria')}
            placeholder={t('workspace.noteList.searchPlaceholder')}
            value={query}
            onChange={(event) => onQuery(event.target.value)}
          />
        </div>
      </div>
      <div className="stats" aria-label={t('workspace.noteList.statsAria')}>
        <div className="stat" data-testid="stat-notes">
          <span className="stat__value">{stats.notes}</span>{' '}
          <span className="stat__label">{t('workspace.noteList.stats.notes')}</span>
        </div>
        <div className="stat" data-testid="stat-tags">
          <span className="stat__value">{stats.tags}</span>{' '}
          <span className="stat__label">{t('workspace.noteList.stats.tags')}</span>
        </div>
        <div className="stat" data-testid="stat-verified">
          <span className="stat__value">{stats.verified}</span>{' '}
          <span className="stat__label">{t('workspace.noteList.stats.verified')}</span>
        </div>
        <div className="stat" data-testid="stat-open">
          <span className="stat__value">{stats.open}</span>{' '}
          <span className="stat__label">{t('workspace.noteList.stats.open')}</span>
        </div>
      </div>
      <div
        className="verdict-filter"
        role="group"
        aria-label={t('workspace.noteList.verdictFilterAria')}
      >
        {VERDICT_FILTERS.map(([key, labelKey, value]) => {
          const label = t(labelKey);
          return (
            <button
              key={key}
              type="button"
              className="chip"
              aria-label={t('workspace.noteList.verdictFilterOptionAria', { label })}
              data-testid={`verdict-filter-${key}`}
              aria-pressed={verdictFilter === value}
              onClick={() => setVerdictFilter(value)}
            >
              {label}
            </button>
          );
        })}
        {syncStates && (
          <button
            type="button"
            className="chip"
            data-testid="sync-filter"
            aria-pressed={syncOnly}
            onClick={() => setSyncOnly((value) => !value)}
          >
            {t('workspace.noteList.syncFilter')}
          </button>
        )}
      </div>
      <div className="sidebar-scroll">
        {tags.length > 0 && <TagFilter tags={tags} tagFilter={tagFilter} onTag={onTag} />}
        {issues.length > 0 && (
          <div className="error-banner" role="alert" data-testid="note-issues">
            <p>{t('workspace.noteList.issuesTitle')}</p>
            <ul>
              {issues.map((issue) => (
                <li key={issue.path}>
                  {t('workspace.noteList.issueItem', {
                    path: issue.path,
                    message: issue.message,
                  })}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="note-list">
          {visibleNotes.map((note) => {
            const publish = publishStatus?.[note.id];
            const sync = syncStates?.[note.id];
            const queue =
              verdictFilter === 'open'
                ? openQueueLabel(note, verdictRecords?.[note.id], now, t)
                : null;
            const publishLabel = publish ? t(PUBLISH_LABEL_KEYS[publish]) : '';
            return (
              <button
                key={note.id}
                data-testid="note-row"
                data-reason-state={queue?.state}
                className={`note-item${note.id === activeId ? ' note-item--active' : ''}`}
                onClick={() => onOpen(note.id)}
              >
                <span className="note-item__head">
                  <span className="note-item__title" title={note.title || untitled}>
                    {note.title || untitled}
                  </span>
                </span>
                <span className="note-item__meta">
                  {statusLabel(note.status, locale)} · {verdictLabel(note.verdict, locale)}
                  {queue ? ` · ${queue.text}` : ''}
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
                    title={`RAG ${publishLabel}`}
                  >
                    <span className="sr-only">RAG {publishLabel}</span>
                  </span>
                )}
                {sync && (
                  <span
                    className={`note-item__sync note-item__sync--${sync}`}
                    data-testid="note-sync"
                    data-sync-state={sync}
                    title={`${t('workspace.sync.aria')} · ${syncLabel(sync, locale)}`}
                  >
                    {syncLabel(sync, locale)}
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
                ? t('workspace.noteList.empty.query')
                : syncOnly && syncStates
                  ? t('workspace.noteList.empty.sync')
                  : tagFilter && notes.length > 0 && verdictFilter
                    ? t('workspace.noteList.empty.combined')
                    : tagFilter
                      ? t('workspace.noteList.empty.tag')
                      : verdictFilter
                        ? t('workspace.noteList.empty.verdict')
                        : t('workspace.noteList.empty.none')}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
