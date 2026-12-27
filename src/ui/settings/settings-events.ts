export type SettingsPage =
  | 'general'
  | 'appearance'
  | 'editor'
  | 'models'
  | 'image'
  | 'speech'
  | 'routing'
  | 'rag'
  | 'import'
  | 'prompts'
  | 'skills'
  | 'diagnostics';

const OPEN_EVENT = 'touchstone:open-settings';
const ONBOARDING_RESTART_EVENT = 'touchstone:restart-onboarding';

export function requestOpenSettings(page: SettingsPage): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<SettingsPage>(OPEN_EVENT, { detail: page }));
}

export function subscribeOpenSettings(handler: (page: SettingsPage) => void): () => void {
  const listener = (event: Event) => {
    const page = (event as CustomEvent<SettingsPage>).detail;
    if (page) handler(page);
  };
  window.addEventListener(OPEN_EVENT, listener);
  return () => window.removeEventListener(OPEN_EVENT, listener);
}

/** 设置 → 通用与个性化底部「重新打开初始引导」：清标记后通知应用壳重新显示向导（T4 · E2）。 */
export function requestOnboardingRestart(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(ONBOARDING_RESTART_EVENT));
}

export function subscribeOnboardingRestart(handler: () => void): () => void {
  const listener = () => handler();
  window.addEventListener(ONBOARDING_RESTART_EVENT, listener);
  return () => window.removeEventListener(ONBOARDING_RESTART_EVENT, listener);
}
