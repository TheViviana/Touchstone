import type { MessageKey } from '@kernel';
import type { SettingsPage } from './settings-events';
import { SETTINGS_PAGES, settingsTabForPage } from './settings-pages';

export interface SettingsSearchEntryDef {
  id: string;
  page: SettingsPage;
  tab?: string;
  anchor: string;
  labelKey: MessageKey;
  keywordsKey: MessageKey;
}

/** 设置项级搜索索引：每个分区指向卡片/折叠区的 data-search-anchor，并带同义词。 */
export const SETTINGS_SEARCH_ENTRIES: readonly SettingsSearchEntryDef[] = [
  {
    id: 'language-locale',
    page: 'language',
    anchor: 'card-language',
    labelKey: 'settings.search.languageLocale.label',
    keywordsKey: 'settings.search.languageLocale.keywords',
  },
  {
    id: 'language-profile',
    page: 'language',
    anchor: 'card-profile',
    labelKey: 'settings.search.languageProfile.label',
    keywordsKey: 'settings.search.languageProfile.keywords',
  },
  {
    id: 'appearance-theme',
    page: 'appearance',
    anchor: 'card-theme',
    labelKey: 'settings.search.appearanceTheme.label',
    keywordsKey: 'settings.search.appearanceTheme.keywords',
  },
  {
    id: 'appearance-accent',
    page: 'appearance',
    anchor: 'card-accent',
    labelKey: 'settings.search.appearanceAccent.label',
    keywordsKey: 'settings.search.appearanceAccent.keywords',
  },
  {
    id: 'appearance-secondary',
    page: 'appearance',
    anchor: 'card-secondary',
    labelKey: 'settings.search.appearanceSecondary.label',
    keywordsKey: 'settings.search.appearanceSecondary.keywords',
  },
  {
    id: 'appearance-material',
    page: 'appearance',
    anchor: 'card-material',
    labelKey: 'settings.search.appearanceMaterial.label',
    keywordsKey: 'settings.search.appearanceMaterial.keywords',
  },
  {
    id: 'editor-view',
    page: 'editor',
    anchor: 'card-editor-view',
    labelKey: 'settings.search.editorView.label',
    keywordsKey: 'settings.search.editorView.keywords',
  },
  {
    id: 'editor-typography',
    page: 'editor',
    anchor: 'card-editor-typography',
    labelKey: 'settings.search.editorTypography.label',
    keywordsKey: 'settings.search.editorTypography.keywords',
  },
  {
    id: 'models-provider',
    page: 'models',
    anchor: 'card-models-provider',
    labelKey: 'settings.search.modelsProvider.label',
    keywordsKey: 'settings.search.modelsProvider.keywords',
  },
  {
    id: 'models-key',
    page: 'models',
    anchor: 'card-models-key',
    labelKey: 'settings.search.modelsKey.label',
    keywordsKey: 'settings.search.modelsKey.keywords',
  },
  {
    id: 'tasks-routing',
    page: 'tasks',
    anchor: 'card-tasks-routing',
    labelKey: 'settings.search.tasksRouting.label',
    keywordsKey: 'settings.search.tasksRouting.keywords',
  },
  {
    id: 'tasks-translate',
    page: 'tasks',
    anchor: 'card-translation',
    labelKey: 'settings.search.tasksTranslate.label',
    keywordsKey: 'settings.search.tasksTranslate.keywords',
  },
  {
    id: 'chat-prefs',
    page: 'chat',
    anchor: 'card-chat-prefs',
    labelKey: 'settings.search.chatPrefs.label',
    keywordsKey: 'settings.search.chatPrefs.keywords',
  },
  {
    id: 'chat-advanced',
    page: 'chat',
    anchor: 'card-chat-advanced',
    labelKey: 'settings.search.chatAdvanced.label',
    keywordsKey: 'settings.search.chatAdvanced.keywords',
  },
  {
    id: 'rag-engine',
    page: 'rag',
    anchor: 'card-rag-engine',
    labelKey: 'settings.search.ragEngine.label',
    keywordsKey: 'settings.search.ragEngine.keywords',
  },
  {
    id: 'rag-params',
    page: 'rag',
    anchor: 'card-rag-params',
    labelKey: 'settings.search.ragParams.label',
    keywordsKey: 'settings.search.ragParams.keywords',
  },
  {
    id: 'rag-status',
    page: 'rag',
    anchor: 'card-rag-status',
    labelKey: 'settings.search.ragStatus.label',
    keywordsKey: 'settings.search.ragStatus.keywords',
  },
  {
    id: 'rag-prefs',
    page: 'rag',
    anchor: 'card-rag-prefs',
    labelKey: 'settings.search.ragPrefs.label',
    keywordsKey: 'settings.search.ragPrefs.keywords',
  },
  {
    id: 'import-parsing',
    page: 'import',
    anchor: 'card-import-parsing',
    labelKey: 'settings.search.importParsing.label',
    keywordsKey: 'settings.search.importParsing.keywords',
  },
  {
    id: 'import-official',
    page: 'import',
    anchor: 'card-import-official',
    labelKey: 'settings.search.importOfficial.label',
    keywordsKey: 'settings.search.importOfficial.keywords',
  },
  {
    id: 'image-service',
    page: 'image',
    anchor: 'card-image-service',
    labelKey: 'settings.search.imageService.label',
    keywordsKey: 'settings.search.imageService.keywords',
  },
  {
    id: 'image-key',
    page: 'image',
    anchor: 'card-image-key',
    labelKey: 'settings.search.imageKey.label',
    keywordsKey: 'settings.search.imageKey.keywords',
  },
  {
    id: 'speech-tts',
    page: 'speech',
    tab: 'tts',
    anchor: 'card-tts',
    labelKey: 'settings.search.speechTts.label',
    keywordsKey: 'settings.search.speechTts.keywords',
  },
  {
    id: 'speech-tts-key',
    page: 'speech',
    tab: 'tts',
    anchor: 'card-tts-key',
    labelKey: 'settings.search.speechTtsKey.label',
    keywordsKey: 'settings.search.speechTtsKey.keywords',
  },
  {
    id: 'speech-stt',
    page: 'speech',
    tab: 'stt',
    anchor: 'card-stt',
    labelKey: 'settings.search.speechStt.label',
    keywordsKey: 'settings.search.speechStt.keywords',
  },
  {
    id: 'speech-stt-key',
    page: 'speech',
    tab: 'stt',
    anchor: 'card-stt-key',
    labelKey: 'settings.search.speechSttKey.label',
    keywordsKey: 'settings.search.speechSttKey.keywords',
  },
  {
    id: 'prompts-library',
    page: 'prompts',
    tab: 'prompts',
    anchor: 'card-prompts',
    labelKey: 'settings.search.promptsLibrary.label',
    keywordsKey: 'settings.search.promptsLibrary.keywords',
  },
  {
    id: 'prompts-memory',
    page: 'prompts',
    tab: 'memories',
    anchor: 'card-memories',
    labelKey: 'settings.search.promptsMemory.label',
    keywordsKey: 'settings.search.promptsMemory.keywords',
  },
  {
    id: 'prompts-system',
    page: 'prompts',
    tab: 'system',
    anchor: 'card-system-prompts',
    labelKey: 'settings.search.promptsSystem.label',
    keywordsKey: 'settings.search.promptsSystem.keywords',
  },
  {
    id: 'skills',
    page: 'skills',
    anchor: 'card-skills',
    labelKey: 'settings.search.skills.label',
    keywordsKey: 'settings.search.skills.keywords',
  },
  {
    id: 'diagnostics-health',
    page: 'diagnostics',
    tab: 'health',
    anchor: 'card-health-status',
    labelKey: 'settings.search.diagnosticsHealth.label',
    keywordsKey: 'settings.search.diagnosticsHealth.keywords',
  },
  {
    id: 'diagnostics-actions',
    page: 'diagnostics',
    tab: 'health',
    anchor: 'card-health-actions',
    labelKey: 'settings.search.diagnosticsActions.label',
    keywordsKey: 'settings.search.diagnosticsActions.keywords',
  },
  {
    id: 'diagnostics-update',
    page: 'diagnostics',
    tab: 'health',
    anchor: 'card-update',
    labelKey: 'settings.search.diagnosticsUpdate.label',
    keywordsKey: 'settings.search.diagnosticsUpdate.keywords',
  },
  {
    id: 'diagnostics-backups',
    page: 'diagnostics',
    tab: 'data',
    anchor: 'card-backups',
    labelKey: 'settings.search.diagnosticsBackups.label',
    keywordsKey: 'settings.search.diagnosticsBackups.keywords',
  },
  {
    id: 'diagnostics-trash',
    page: 'diagnostics',
    tab: 'data',
    anchor: 'card-trash',
    labelKey: 'settings.search.diagnosticsTrash.label',
    keywordsKey: 'settings.search.diagnosticsTrash.keywords',
  },
  {
    id: 'diagnostics-maintenance',
    page: 'diagnostics',
    tab: 'data',
    anchor: 'card-maintenance',
    labelKey: 'settings.search.diagnosticsMaintenance.label',
    keywordsKey: 'settings.search.diagnosticsMaintenance.keywords',
  },
];

export interface SettingsSearchResult {
  id: string;
  page: SettingsPage;
  tab?: string;
  anchor: string;
  pageLabel: string;
  groupLabel: string;
  sectionLabel: string;
  /** 无障碍标签与 title：页面 › 分区。 */
  pathLabel: string;
}

const PAGE_DEFS = new Map(SETTINGS_PAGES.map((page) => [page.id, page]));

/** 按查询串匹配页面、分区、字段标签与同义词，保持导航顺序返回。 */
export function searchSettings(
  t: (key: MessageKey) => string,
  query: string,
): SettingsSearchResult[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return [];
  const results: SettingsSearchResult[] = [];
  for (const entry of SETTINGS_SEARCH_ENTRIES) {
    const page = PAGE_DEFS.get(entry.page);
    if (!page) continue;
    const pageLabel = t(page.labelKey);
    const groupLabel = t(settingsTabForPage(page.id).labelKey);
    const sectionLabel = t(entry.labelKey);
    const haystack = [
      pageLabel,
      t(page.keywordsKey),
      groupLabel,
      sectionLabel,
      t(entry.keywordsKey),
    ]
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(needle)) continue;
    results.push({
      id: entry.id,
      page: entry.page,
      ...(entry.tab ? { tab: entry.tab } : {}),
      anchor: entry.anchor,
      pageLabel,
      groupLabel,
      sectionLabel,
      pathLabel: `${pageLabel} › ${sectionLabel}`,
    });
  }
  return results;
}
