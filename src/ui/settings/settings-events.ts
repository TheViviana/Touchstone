export type SettingsPage = 'appearance' | 'editor' | 'models' | 'rag' | 'import' | 'diagnostics';

const OPEN_EVENT = 'touchstone:open-settings';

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
