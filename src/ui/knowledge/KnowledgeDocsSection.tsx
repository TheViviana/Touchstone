import { useEffect, useMemo, useState } from 'react';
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
        已索引文档：{docs ? docs.length : '—'} 篇
        {docs && docs.length > 0
          ? ` · ${docGroups.length} 个标签${isFiltering ? ` · 匹配 ${visibleEntries.length} 篇` : ''} · 点击标签折叠，点击文件名打开笔记阅读或修改`
          : ''}
      </p>
      {docs && docs.length > 0 ? (
        <div className="knowledge-doc-toolbar">
          <input
            className="input knowledge-doc-search"
            type="search"
            aria-label="搜索已索引文档"
            placeholder="搜索文档名或标签"
            value={docQuery}
            onChange={(event) => setDocQuery(event.target.value)}
          />
          <div className="knowledge-doc-views" role="group" aria-label="文档分组方式">
            <button
              type="button"
              className="button knowledge-doc-view-btn"
              data-testid="knowledge-doc-view-primary"
              aria-pressed={docView === 'primary'}
              onClick={() => switchView('primary')}
            >
              按主标签
            </button>
            <button
              type="button"
              className="button knowledge-doc-view-btn"
              data-testid="knowledge-doc-view-all"
              aria-pressed={docView === 'all'}
              onClick={() => switchView('all')}
            >
              按全部标签
            </button>
          </div>
          <button
            type="button"
            className="button button--ghost"
            data-testid="knowledge-doc-expand-all"
            disabled={isFiltering}
            onClick={() => setAllGroups(true)}
          >
            全部展开
          </button>
          <button
            type="button"
            className="button button--ghost"
            data-testid="knowledge-doc-collapse-all"
            disabled={isFiltering}
            onClick={() => setAllGroups(false)}
          >
            全部收起
          </button>
        </div>
      ) : null}
      {tagFilter ? (
        <div className="knowledge-doc-filter" data-testid="knowledge-doc-filter">
          <span>
            当前标签：<span className="knowledge-doc-filter__tag">#{tagFilter}</span>
          </span>
          <button
            type="button"
            className="button button--ghost"
            aria-label="清除标签筛选"
            onClick={() => setTagFilter(null)}
          >
            清除筛选
          </button>
        </div>
      ) : null}
      {docs && docs.length > 0 && docGroups.length === 0 ? (
        <p className="knowledge-docs__empty" data-testid="knowledge-docs-empty">
          没有匹配「{docQuery.trim() || tagFilter}」的已索引文档。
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
                <span data-testid="knowledge-doc-group-name">{entry.group}</span>
              </span>
              <span className="knowledge-doc-group__count" data-testid="knowledge-doc-group-count">
                {entry.docs.length} 篇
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
                        title="在笔记中打开"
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
                              aria-label={`筛选标签 ${tag.name}`}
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
