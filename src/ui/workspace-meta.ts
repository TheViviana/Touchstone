import { translate } from '@kernel';
import type { Locale, MessageKey, SyncState } from '@kernel';
import type { ViewMode } from './reading/ArticleStage';
import { readPref } from './settings/prefs';
import { getEditorPreferences } from './settings/preferences';

/** 视图偏好与状态文案：与 WorkspaceView 解耦，供工作台与测试复用。 */
export const VIEW_KEY = 'touchstone.view';

/** 读取上次视图；读不到或值非法时回到编辑视图。 */
export function initialView(): ViewMode {
  const stored = readPref(VIEW_KEY);
  if (stored === 'edit' || stored === 'split' || stored === 'read') return stored;
  return getEditorPreferences().defaultView;
}

const STATUS_KEYS: Record<string, MessageKey> = {
  draft: 'workspace.status.draft',
  cleaned: 'workspace.status.cleaned',
  reviewed: 'workspace.status.reviewed',
  published: 'workspace.status.published',
  withdrawn: 'workspace.status.withdrawn',
};

const VERDICT_KEYS: Record<string, MessageKey> = {
  supported: 'workspace.verdict.supported',
  refuted: 'workspace.verdict.refuted',
  open: 'workspace.verdict.open',
};

function buildLabels(keys: Record<string, MessageKey>): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const [value, key] of Object.entries(keys)) labels[value] = translate('zh-Hans', key);
  return labels;
}

export const STATUS_LABEL: Record<string, string> = buildLabels(STATUS_KEYS);

export const VERDICT_LABEL: Record<string, string> = buildLabels(VERDICT_KEYS);

export function statusLabel(status: string, locale: Locale = 'zh-Hans'): string {
  const key = STATUS_KEYS[status];
  return key ? translate(locale, key) : status;
}

export function verdictLabel(verdict: string, locale: Locale = 'zh-Hans'): string {
  const key = VERDICT_KEYS[verdict];
  return key ? translate(locale, key) : verdict;
}

const SYNC_KEYS: Record<SyncState, MessageKey> = {
  draft: 'workspace.sync.status.draft',
  'pending-review': 'workspace.sync.status.pendingReview',
  synced: 'workspace.sync.status.synced',
  stale: 'workspace.sync.status.stale',
  syncing: 'workspace.sync.status.syncing',
  failed: 'workspace.sync.status.failed',
};

export function syncLabel(state: SyncState, locale: Locale = 'zh-Hans'): string {
  return translate(locale, SYNC_KEYS[state]);
}
