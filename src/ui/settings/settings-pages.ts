import type { MessageKey } from '@kernel';
import type { IconName } from '../shell/Icon';
import type { SettingsPage } from './settings-events';

export type SettingsGroupId = 'personal' | 'connections' | 'assistant' | 'system';
export type SettingsEffect = 'instant' | 'save' | 'restart' | 'mixed';

export interface SettingsGroupDef {
  id: SettingsGroupId;
  labelKey: MessageKey;
}

export const SETTINGS_GROUPS: readonly SettingsGroupDef[] = [
  { id: 'personal', labelKey: 'settings.dialog.group.personal' },
  { id: 'connections', labelKey: 'settings.dialog.group.connections' },
  { id: 'assistant', labelKey: 'settings.dialog.group.assistant' },
  { id: 'system', labelKey: 'settings.dialog.group.system' },
];

export type SettingsTabId = 'general' | 'ai' | 'knowledge' | 'media' | 'assistant' | 'system';

export interface SettingsTabDef {
  id: SettingsTabId;
  labelKey: MessageKey;
  icon: IconName;
  pages: readonly SettingsPage[];
}

/** 设置主分区：一屏一个分区，分区内直接按小节纵向展示，不再保留二级页面。 */
export const SETTINGS_TABS: readonly SettingsTabDef[] = [
  {
    id: 'general',
    labelKey: 'settings.dialog.tab.general',
    icon: 'sliders',
    pages: ['language', 'appearance', 'editor'],
  },
  {
    id: 'ai',
    labelKey: 'settings.dialog.tab.ai',
    icon: 'sparkles',
    pages: ['models', 'tasks', 'chat'],
  },
  {
    id: 'knowledge',
    labelKey: 'settings.dialog.tab.knowledge',
    icon: 'database',
    pages: ['rag', 'import'],
  },
  {
    id: 'media',
    labelKey: 'settings.dialog.tab.media',
    icon: 'image',
    pages: ['image', 'speech'],
  },
  {
    id: 'assistant',
    labelKey: 'settings.dialog.tab.assistant',
    icon: 'book-open',
    pages: ['prompts', 'skills'],
  },
  {
    id: 'system',
    labelKey: 'settings.dialog.tab.system',
    icon: 'list-checks',
    pages: ['diagnostics'],
  },
];

export function settingsTabForPage(page: SettingsPage): SettingsTabDef {
  return SETTINGS_TABS.find((tab) => tab.pages.includes(page)) as SettingsTabDef;
}

/** 共用 config.toml 草稿的设置页；同一分区同时展示时只由第一页展示加载错误。 */
export const SETTINGS_CONFIG_PAGES: readonly SettingsPage[] = [
  'models',
  'tasks',
  'rag',
  'import',
  'image',
  'speech',
];

export interface SettingsPageDef {
  id: SettingsPage;
  labelKey: MessageKey;
  hintKey: MessageKey;
  keywordsKey: MessageKey;
  group: SettingsGroupId;
  icon: IconName;
  effect: SettingsEffect;
}

export const SETTINGS_PAGES: readonly SettingsPageDef[] = [
  {
    id: 'language',
    labelKey: 'settings.dialog.page.language.label',
    hintKey: 'settings.dialog.page.language.hint',
    keywordsKey: 'settings.dialog.page.language.keywords',
    group: 'personal',
    icon: 'message',
    effect: 'mixed',
  },
  {
    id: 'appearance',
    labelKey: 'settings.dialog.page.appearance.label',
    hintKey: 'settings.dialog.page.appearance.hint',
    keywordsKey: 'settings.dialog.page.appearance.keywords',
    group: 'personal',
    icon: 'sun',
    effect: 'instant',
  },
  {
    id: 'editor',
    labelKey: 'settings.dialog.page.editor.label',
    hintKey: 'settings.dialog.page.editor.hint',
    keywordsKey: 'settings.dialog.page.editor.keywords',
    group: 'personal',
    icon: 'pencil',
    effect: 'instant',
  },
  {
    id: 'models',
    labelKey: 'settings.dialog.page.models.label',
    hintKey: 'settings.dialog.page.models.hint',
    keywordsKey: 'settings.dialog.page.models.keywords',
    group: 'connections',
    icon: 'sparkles',
    effect: 'save',
  },
  {
    id: 'tasks',
    labelKey: 'settings.dialog.page.tasks.label',
    hintKey: 'settings.dialog.page.tasks.hint',
    keywordsKey: 'settings.dialog.page.tasks.keywords',
    group: 'connections',
    icon: 'translate',
    effect: 'mixed',
  },
  {
    id: 'chat',
    labelKey: 'settings.dialog.page.chat.label',
    hintKey: 'settings.dialog.page.chat.hint',
    keywordsKey: 'settings.dialog.page.chat.keywords',
    group: 'connections',
    icon: 'outline',
    effect: 'save',
  },
  {
    id: 'rag',
    labelKey: 'settings.dialog.page.rag.label',
    hintKey: 'settings.dialog.page.rag.hint',
    keywordsKey: 'settings.dialog.page.rag.keywords',
    group: 'connections',
    icon: 'database',
    effect: 'mixed',
  },
  {
    id: 'import',
    labelKey: 'settings.dialog.page.import.label',
    hintKey: 'settings.dialog.page.import.hint',
    keywordsKey: 'settings.dialog.page.import.keywords',
    group: 'connections',
    icon: 'file-plus',
    effect: 'restart',
  },
  {
    id: 'image',
    labelKey: 'settings.dialog.page.image.label',
    hintKey: 'settings.dialog.page.image.hint',
    keywordsKey: 'settings.dialog.page.image.keywords',
    group: 'connections',
    icon: 'image',
    effect: 'save',
  },
  {
    id: 'speech',
    labelKey: 'settings.dialog.page.speech.label',
    hintKey: 'settings.dialog.page.speech.hint',
    keywordsKey: 'settings.dialog.page.speech.keywords',
    group: 'connections',
    icon: 'speaker',
    effect: 'save',
  },
  {
    id: 'prompts',
    labelKey: 'settings.dialog.page.prompts.label',
    hintKey: 'settings.dialog.page.prompts.hint',
    keywordsKey: 'settings.dialog.page.prompts.keywords',
    group: 'assistant',
    icon: 'book-open',
    effect: 'mixed',
  },
  {
    id: 'skills',
    labelKey: 'settings.dialog.page.skills.label',
    hintKey: 'settings.dialog.page.skills.hint',
    keywordsKey: 'settings.dialog.page.skills.keywords',
    group: 'assistant',
    icon: 'list-checks',
    effect: 'save',
  },
  {
    id: 'diagnostics',
    labelKey: 'settings.dialog.page.diagnostics.label',
    hintKey: 'settings.dialog.page.diagnostics.hint',
    keywordsKey: 'settings.dialog.page.diagnostics.keywords',
    group: 'system',
    icon: 'sliders',
    effect: 'instant',
  },
];

export const SETTINGS_EFFECT_KEYS: Readonly<Record<SettingsEffect, MessageKey>> = {
  instant: 'settings.dialog.effect.instant',
  save: 'settings.dialog.effect.save',
  restart: 'settings.dialog.effect.restart',
  mixed: 'settings.dialog.effect.mixed',
};
