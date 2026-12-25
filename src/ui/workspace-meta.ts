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

export const STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  cleaned: '已清洗',
  reviewed: '已审核',
  published: '已发布',
  withdrawn: '已撤回',
};

export const VERDICT_LABEL: Record<string, string> = {
  supported: '支持',
  refuted: '证伪',
  open: '待验证',
};
