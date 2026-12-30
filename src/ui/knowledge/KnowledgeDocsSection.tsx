import { useEffect, useMemo, useState } from 'react';
import { useT } from '../i18n/locale-context';
import {
  loadDirectoryTagMode,
  subscribeRagPrefs,
  type DirectoryTagMode,
} from '../settings/rag-prefs';
import { Icon } from '../shell/Icon';
import {
  buildKnowledgeDocEntries,
  filterKnowledgeDocEntries,
  groupKnowledgeDocEntries,
  type KnowledgeDocGroup,
  type KnowledgeGroupView,
} from './doc-tags';
import {
  loadKnowledgeGroupState,
  loadKnowledgeView,
  saveKnowledgeGroupState,
  saveKnowledgeView,
  type KnowledgeGroupOpenMap,
} from './knowledge-prefs';

export interface KnowledgeDocsSectionProps {
  docs: string[] | null;
  tagsForDocument?: (doc: string) => readonly string[];
  onOpenDocument?: (doc: string) => void;
}

/** 知识库「已索引文档」区：默认按主标签分组，可切换全部标签、搜索、按标签筛选并记忆折叠状态。 */
export function KnowledgeDocsSection({
  docs,
  tagsForDocument,
  onOpenDocument,
}: KnowledgeDocsSectionProps) {
  const t = useT();
  const [docQuery, setDocQuery] = useState('');
  const [docView, setDocView] = useState<KnowledgeGroupView>(() => loadKnowledgeView());
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [groupOpen, setGroupOpen] = useState<KnowledgeGroupOpenMap>(() =>
    loadKnowledgeGroupState(),
  );
  const [directoryTagMode, setDirectoryTagMode] = useState<DirectoryTagMode>(() =>
    loadDirectoryTagMode(),
  );

  useEffect(
    () =>
      subscribeRagPrefs(() => {
        setDirectoryTagMode(loadDirectoryTagMode());
      }),
    [],
  );

  const docEntries = useMemo(
    () => buildKnowledgeDocEntries(docs ?? [], tagsForDocument, directoryTagMode),
    [docs, tagsForDocument, directoryTagMode],
  );
  const visibleEntries = useMemo(
    () => filterKnowledgeDocEntries(docEntries, docQuery, tagFilter),
    [docEntries, docQuery, tagFilter],
  );
  const docGroups = useMemo(
    () => groupKnowledgeDocEntries(visibleEntries, docView),
    [visibleEntries, docView],
  );
  const entriesByDoc = useMemo(
    () => new Map(visibleEntries.map((entry) => [entry.doc, entry])),
    [visibleEntries],
  );
  const isFiltering = docQuery.trim() !== '' || tagFilter !== null;

  function groupKey(entry: KnowledgeDocGroup): string {
    return `${docView}:${entry.source}:${entry.group}`;
  }

  function isGroupOpen(entry: KnowledgeDocGroup, index: number): boolean {
    if (isFiltering) return true;
    return groupOpen[groupKey(entry)] ?? (docGroups.length <= 4 || index < 3);
  }

  function toggleGroup(entry: KnowledgeDocGroup, open: boolean): void {
    const key = groupKey(entry);
    setGroupOpen((previous) => {
      const next = { ...previous, [key]: !open };
      saveKnowledgeGroupState(next);
      return next;
    });
  }

  function setAllGroups(open: boolean): void {
    setGroupOpen((previous) => {
      const next = { ...previous };
      for (const entry of docGroups) next[groupKey(entry)] = open;
      saveKnowledgeGroupState(next);
      return next;
    });
  }

  function switchView(view: KnowledgeGroupView): void {
    setDocView(view);
    saveKnowledgeView(view);
  }

  return (
    <div className="knowledge-docs" data-testid="knowledge-docs">
      <p className="knowledge-docs__summary">
        {t('knowledge.docs.summaryCount', { count: docs ? docs.length : '—' })}
        {docs && docs.length > 0
          ? `${t('knowledge.docs.summaryTags', { count: docGroups.length })}${
              isFiltering
                ? t('knowledge.docs.summaryMatched', { count: visibleEntries.length })
                : ''
            }${t('knowledge.docs.summaryHint')}`
          : ''}
      </p>
      {docs && docs.length > 0 ? (
        <div className="knowledge-doc-toolbar">
          <input
            className="input knowledge-doc-search"
            type="search"
            aria-label={t('knowledge.docs.searchAria')}
            placeholder={t('knowledge.docs.searchPlaceholder')}
            value={docQuery}
            onChange={(event) => setDocQuery(event.target.value)}
          />
          <div
            className="knowledge-doc-views"
            role="group"
            aria-label={t('knowledge.docs.viewGroupAria')}
          >
            <button
              type="button"
              className="button knowledge-doc-view-btn"
              data-testid="knowledge-doc-view-primary"
              aria-pressed={docView === 'primary'}
              onClick={() => switchView('primary')}
            >
              {t('knowledge.docs.viewPrimary')}
            </button>
            <button
              type="button"
              className="button knowledge-doc-view-btn"
              data-testid="knowledge-doc-view-all"
              aria-pressed={docView === 'all'}
              onClick={() => switchView('all')}
            >
              {t('knowledge.docs.viewAll')}
            </button>
          </div>
          <button
            type="button"
            className="button button--ghost"
            data-testid="knowledge-doc-expand-all"
            disabled={isFiltering}
            onClick={() => setAllGroups(true)}
          >
            {t('knowledge.docs.expandAll')}
          </button>
          <button
            type="button"
            className="button button--ghost"
            data-testid="knowledge-doc-collapse-all"
            disabled={isFiltering}
            onClick={() => setAllGroups(false)}
          >
            {t('knowledge.docs.collapseAll')}
          </button>
        </div>
      ) : null}
      {tagFilter ? (
        <div className="knowledge-doc-filter" data-testid="knowledge-doc-filter">
          <span>
            {t('knowledge.docs.currentTag')}
            <span className="knowledge-doc-filter__tag">#{tagFilter}</span>
          </span>
          <button
            type="button"
            className="button button--ghost"
            aria-label={t('knowledge.docs.clearFilterAria')}
            onClick={() => setTagFilter(null)}
          >
            {t('knowledge.docs.clearFilter')}
          </button>
        </div>
      ) : null}
      {docs && docs.length > 0 && docGroups.length === 0 ? (
        <p className="knowledge-docs__empty" data-testid="knowledge-docs-empty">
          {t('knowledge.docs.empty', { query: docQuery.trim() || tagFilter || '' })}
        </p>
      ) : null}
      {docGroups.map((entry, index) => {
        const open = isGroupOpen(entry, index);
        const key = groupKey(entry);
        return (
          <section
            key={key}
            className={`knowledge-doc-group knowledge-doc-group--${entry.source}`}
            data-testid="knowledge-doc-group"
            data-source={entry.source}
          >
            <button
              type="button"
              className="knowledge-doc-group__summary"
              aria-expanded={open}
              onClick={() => toggleGroup(entry, open)}
            >
              <span className="knowledge-doc-group__name">
                <span className="knowledge-doc-group__chevron" aria-hidden="true">
                  {open ? '▾' : '▸'}
                </span>
                {entry.source === 'directory' ? (
                  <Icon name="folder" size={12} className="knowledge-doc-group__icon" />
                ) : (
                  <span className="knowledge-doc-group__tag">
                    {entry.source === 'explicit' ? '#' : '·'}
                  </span>
                )}
                <span data-testid="knowledge-doc-group-name">
                  {entry.source === 'none' ? t('knowledge.untagged') : entry.group}
                </span>
              </span>
              <span className="knowledge-doc-group__count" data-testid="knowledge-doc-group-count">
                {t('knowledge.docs.groupCount', { count: entry.docs.length })}
              </span>
            </button>
            {open ? (
              <ul className="knowledge-doc-list">
                {entry.docs.map((doc) => {
                  const docEntry = entriesByDoc.get(doc);
                  return (
                    <li
                      key={`${entry.group}-${doc}`}
                      className="knowledge-doc-item"
                      data-testid="knowledge-doc"
                    >
                      <button
                        type="button"
                        className="knowledge-doc-item__name"
                        title={t('knowledge.docs.openInNote')}
                        onClick={() => onOpenDocument?.(doc)}
                      >
                        {doc}
                      </button>
                      {docView === 'primary' && docEntry && docEntry.otherTags.length > 0 ? (
                        <span className="knowledge-doc-item__tags">
                          {docEntry.otherTags.map((tag) => (
                            <button
                              key={tag.name}
                              type="button"
                              className="knowledge-doc-tag-chip"
                              data-testid="knowledge-doc-tag-chip"
                              aria-label={t('knowledge.article.filterTagAria', {
                                tag: tag.name,
                              })}
                              aria-pressed={tagFilter === tag.name}
                              onClick={() => setTagFilter(tag.name)}
                            >
                              #{tag.name}
                            </button>
                          ))}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
