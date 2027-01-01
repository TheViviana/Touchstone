export const SETTINGS_PAGE_IDS = [
  'language',
  'appearance',
  'editor',
  'models',
  'tasks',
  'chat',
  'rag',
  'import',
  'image',
  'speech',
  'prompts',
  'skills',
  'diagnostics',
] as const;

export type SettingsPage = (typeof SETTINGS_PAGE_IDS)[number];

/** 旧页面标识（本地存储/既有调用）；打开时自动映射到新页面。 */
export type LegacySettingsPage = 'general' | 'routing';

const PAGE_ALIASES: Readonly<Record<string, SettingsPage>> = {
  general: 'language',
  routing: 'tasks',
};

/** 把存储值或事件参数归一为新页面标识；非法值返回 null。 */
export function normalizeSettingsPage(value: unknown): SettingsPage | null {
  if (typeof value !== 'string') return null;
  const mapped = PAGE_ALIASES[value] ?? value;
  return (SETTINGS_PAGE_IDS as readonly string[]).includes(mapped)
    ? (mapped as SettingsPage)
    : null;
}

const OPEN_EVENT = 'touchstone:open-settings';
const ONBOARDING_RESTART_EVENT = 'touchstone:restart-onboarding';

export function requestOpenSettings(page: SettingsPage | LegacySettingsPage): void {
  if (typeof window === 'undefined') return;
  const target = normalizeSettingsPage(page);
  if (!target) return;
  window.dispatchEvent(new CustomEvent<SettingsPage>(OPEN_EVENT, { detail: target }));
}

export function subscribeOpenSettings(handler: (page: SettingsPage) => void): () => void {
  const listener = (event: Event) => {
    const page = normalizeSettingsPage((event as CustomEvent<unknown>).detail);
    if (page) handler(page);
  };
  window.addEventListener(OPEN_EVENT, listener);
  return () => window.removeEventListener(OPEN_EVENT, listener);
}

/** 设置 → 数据与备份底部「重新打开初始引导」：清标记后通知应用壳重新显示向导（T4 · E2）。 */
export function requestOnboardingRestart(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(ONBOARDING_RESTART_EVENT));
}

export function subscribeOnboardingRestart(handler: () => void): () => void {
  const listener = () => handler();
  window.addEventListener(ONBOARDING_RESTART_EVENT, listener);
  return () => window.removeEventListener(ONBOARDING_RESTART_EVENT, listener);
}
