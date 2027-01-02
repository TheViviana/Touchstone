import { useDeferredValue, useEffect, useMemo, useSyncExternalStore } from 'react';
import {
  buildKnowledgeIndex,
  extractInlineTags,
  noteStats,
  parseArticleOutline,
  parseMarkdownDocument,
} from '@kernel';
import { searchWorkspaceSnapshot } from '@services';
import type { PublishPipeline, TranslateService, WorkspaceStore } from '@services';
import { useEditorMemory } from '../assistant/useEditorMemory';
import { useT } from '../i18n/locale-context';
import { autosaveSignature, useAutosave } from '../editor/useAutosave';
import type { ViewMode } from '../reading/ArticleStage';
import { useTranslation } from '../reading/useTranslation';
import { writePref } from '../settings/prefs';
import { VIEW_KEY } from '../workspace-meta';
import { usePublishStatus } from './usePublishStatus';
import { useSyncStatus } from './useSyncStatus';

export interface WorkspaceModelInput {
  store: WorkspaceStore;
  translate?: TranslateService;
  publish?: PublishPipeline;
  tagFilter: string | null;
  viewMode: ViewMode;
  onNotice(message: string): void;
  onTranslationStarted(): void;
}

/**
 * WorkspaceView 的派生数据层：把快照订阅、正文解析、知识索引、检索筛选、自动保存、翻译、大纲
 * 与发布状态从组件渲染中拆出，避免视图文件逼近 600 行上限，也便于单独演进缓存策略。
 */
export function useWorkspaceModel({
  store,
  translate,
  publish,
  tagFilter,
  viewMode,
  onNotice,
  onTranslationStarted,
}: WorkspaceModelInput) {
  const t = useT();
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const inlineTagCache = useMemo(
    () => new WeakMap<object, ReturnType<typeof extractInlineTags>>(),
    [],
  );
  const active = snapshot.active;
  const body = active?.body ?? '';
  const activeId = active?.id ?? null;
  const deferredBody = useDeferredValue(body);
  useEditorMemory(activeId, active?.title ?? '', deferredBody, active?.tags ?? []);
  // 编辑模式不渲染 Markdown 预览：长 PDF 转出的几十万字不必解析成 mdast，切到阅读/分栏再算。
  const doc = useMemo(
    () => (activeId && viewMode !== 'edit' ? parseMarkdownDocument(deferredBody) : null),
    [activeId, deferredBody, viewMode],
  );
  const deferredNotes = useDeferredValue(snapshot.notes);
  const knowledge = useMemo(
    () =>
      buildKnowledgeIndex(
        deferredNotes.map(({ id, title, body: noteBody, tags }) => ({
          id,
          title,
          body: noteBody,
          tags,
        })),
      ),
    [deferredNotes],
  );
  // 统计与检索只依赖快照：每次渲染重算会把整份笔记的计数摊到每个 keystroke 上。
  const searched = useMemo(
    () =>
      searchWorkspaceSnapshot({
        notes: snapshot.notes,
        active: snapshot.active,
        query: snapshot.query,
      }),
    [snapshot.notes, snapshot.active, snapshot.query],
  );
  const notes = useMemo(() => {
    if (!tagFilter) return searched;
    return searched.filter((note) => {
      if (note.tags.includes(tagFilter)) return true;
      let inlineTags = inlineTagCache.get(note);
      if (inlineTags === undefined) {
        inlineTags = extractInlineTags(note.body);
        inlineTagCache.set(note, inlineTags);
      }
      return inlineTags.includes(tagFilter);
    });
  }, [searched, tagFilter, inlineTagCache]);
  const stats = useMemo(
    () =>
      noteStats(snapshot.notes.map((note) => (note.id === active?.id && active ? active : note))),
    [snapshot.notes, active],
  );
  const persisted = active ? snapshot.notes.find((note) => note.id === active.id) : undefined;
  const autosave = useAutosave({
    value: active ? autosaveSignature(active) : '',
    savedValue: persisted ? autosaveSignature(persisted) : null,
    save: () => store.save(),
    isConflict: () => store.getSnapshot().conflict,
  });
  const translation = useTranslation({
    service: translate,
    text: body,
    noteId: activeId,
    onNotice,
    onStarted: onTranslationStarted,
  });
  // 大纲按延迟后的正文计算，避免每个按键都对整篇长 PDF 做一次逐行扫描。
  const outlineItems = useMemo(() => parseArticleOutline(deferredBody), [deferredBody]);
  useEffect(() => {
    // 视图偏好不持久化也能继续使用。
    writePref(VIEW_KEY, viewMode);
  }, [viewMode]);
  const {
    status: publishStatus,
    records: publishRecords,
    refresh: refreshPublishStatus,
  } = usePublishStatus(publish, snapshot.notes.length);
  const sync = useSyncStatus({
    ...(publish ? { publish } : {}),
    records: publishRecords,
    notes: snapshot.notes,
    active,
  });
  const activePublished = active ? publishStatus[active.id] === 'published' : false;
  const metaText =
    autosave.status === 'saving'
      ? t('workspace.autosave.saving')
      : autosave.status === 'error'
        ? t('workspace.autosave.error')
        : snapshot.dirty
          ? t('workspace.autosave.unsaved')
          : snapshot.message || t('workspace.autosave.saved');
  return {
    snapshot,
    active,
    body,
    activeId,
    doc,
    knowledge,
    notes,
    stats,
    autosave,
    translation,
    outlineItems,
    publishStatus,
    refreshPublishStatus,
    activePublished,
    syncStates: sync.states,
    activeSyncState: sync.active,
    markSync: sync.mark,
    metaText,
  };
}
