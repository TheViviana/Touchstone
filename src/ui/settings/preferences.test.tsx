import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { AppearancePanel } from './AppearancePanel';
import { EditorPanel } from './EditorPanel';
import {
  ACCENT_PRESETS,
  SECONDARY_PRESETS,
  applyAppearance,
  applyEditorPreferences,
  getAppearancePreferences,
  getEditorPreferences,
  setAppearancePreferences,
  setEditorPreferences,
  useAppearancePreferences,
  useEditorPreferences,
} from './preferences';
import {
  loadDirectoryTagMode,
  loadRagTopK,
  saveDirectoryTagMode,
  saveRagTopK,
  subscribeRagPrefs,
} from './rag-prefs';
import { requestOpenSettings, subscribeOpenSettings, type SettingsPage } from './settings-events';
import { SettingsShortcut } from './SettingsShortcut';

function memoryStorage(
  initial: Record<string, string> = {},
): Storage & { dump: Record<string, string> } {
  const dump: Record<string, string> = { ...initial };
  return {
    dump,
    get length() {
      return Object.keys(dump).length;
    },
    clear() {
      for (const key of Object.keys(dump)) delete dump[key];
    },
    getItem(key) {
      return key in dump ? dump[key]! : null;
    },
    key(index) {
      return Object.keys(dump)[index] ?? null;
    },
    removeItem(key) {
      delete dump[key];
    },
    setItem(key, value) {
      dump[key] = value;
    },
  };
}

const LIGHT_DEFAULT = {
  theme: 'light' as const,
  accent: 'orange' as const,
  secondary: 'blue' as const,
  material: false,
};

const EDITOR_DEFAULT = {
  defaultView: 'edit' as const,
  fontSize: 14,
  lineHeight: 1.65,
  showLineNumbers: true,
  readingWidth: 780,
};

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-material');
  document.documentElement.removeAttribute('style');
  setAppearancePreferences(LIGHT_DEFAULT);
  setEditorPreferences(EDITOR_DEFAULT);
});

test('默认外观偏好为浅色、默认橙、钢蓝、关闭材质；可迁移旧主题值并持久化', () => {
  expect(getAppearancePreferences()).toEqual(LIGHT_DEFAULT);
  setAppearancePreferences({ theme: 'dark', accent: 'mist', secondary: 'teal', material: true });
  expect(getAppearancePreferences()).toEqual({
    theme: 'dark',
    accent: 'mist',
    secondary: 'teal',
    material: true,
  });
  expect(window.localStorage.getItem('touchstone.theme')).toBe('dark');
  expect(window.localStorage.getItem('touchstone.accent')).toBe('mist');
  expect(window.localStorage.getItem('touchstone.secondary')).toBe('teal');
  expect(window.localStorage.getItem('touchstone.material')).toBe('on');

  // 旧版本只保存过主题 light/dark/system，能无缝读取；非法枚举回退默认值。
  window.localStorage.setItem('touchstone.theme', 'system');
  window.localStorage.setItem('touchstone.accent', 'unknown-accent');
  window.localStorage.setItem('touchstone.secondary', 'unknown-secondary');
  window.localStorage.setItem('touchstone.material', 'off');
  expect(getAppearancePreferences()).toEqual({
    theme: 'system',
    accent: 'orange',
    secondary: 'blue',
    material: false,
  });
});

test('applyAppearance 把主题、材质与主辅助色写成根节点变量；无 root 时安全跳过', () => {
  applyAppearance(
    { theme: 'light', accent: 'crimson', secondary: 'rose', material: true },
    'light',
    document.documentElement,
  );
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(document.documentElement.dataset.material).toBe('on');
  const expectedAccent = ACCENT_PRESETS.find((item) => item.id === 'crimson')!.light;
  const expectedSecondary = SECONDARY_PRESETS.find((item) => item.id === 'rose')!.light;
  expect(document.documentElement.style.getPropertyValue('--accent')).toBe(expectedAccent.accent);
  expect(document.documentElement.style.getPropertyValue('--accent-hover')).toBe(
    expectedAccent.hover,
  );
  expect(document.documentElement.style.getPropertyValue('--accent-2')).toBe(expectedSecondary);

  applyAppearance(
    { theme: 'dark', accent: 'orange', secondary: 'blue', material: false },
    'dark',
    document.documentElement,
  );
  expect(document.documentElement.dataset.material).toBe('off');
  expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#efba7d');

  applyAppearance(LIGHT_DEFAULT, 'light', null);
});

test('外观面板切换主题、主色、辅助色与材质立即写入并同步到文档根节点', async () => {
  function Probe() {
    const prefs = useAppearancePreferences();
    return (
      <output data-testid="probe">{`${prefs.theme}/${prefs.accent}/${prefs.secondary}/${prefs.material}`}</output>
    );
  }
  render(
    <>
      <AppearancePanel />
      <Probe />
    </>,
  );

  await userEvent.click(screen.getByRole('radio', { name: '深色' }));
  expect(getAppearancePreferences().theme).toBe('dark');
  expect(document.documentElement.dataset.theme).toBe('dark');
  await userEvent.click(screen.getByRole('combobox', { name: '主色' }));
  await userEvent.click(screen.getByRole('option', { name: '雾蓝' }));
  expect(getAppearancePreferences().accent).toBe('mist');
  expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#9db7ff');
  await userEvent.click(screen.getByRole('combobox', { name: '辅助色' }));
  await userEvent.click(screen.getByRole('option', { name: '松石' }));
  expect(getAppearancePreferences().secondary).toBe('teal');
  await userEvent.click(screen.getByRole('checkbox', { name: /液态玻璃材质/ }));
  expect(getAppearancePreferences().material).toBe(true);
  expect(screen.getByTestId('probe')).toHaveTextContent('dark/mist/teal/true');

  await userEvent.click(screen.getByRole('radio', { name: '跟随系统' }));
  expect(getAppearancePreferences().theme).toBe('system');
  expect(['light', 'dark']).toContain(document.documentElement.dataset.theme);
});

test('编辑偏好默认值、范围夹取与 applyEditorPreferences 写 CSS 变量', () => {
  expect(getEditorPreferences()).toEqual(EDITOR_DEFAULT);
  setEditorPreferences({ fontSize: 16, lineHeight: 1.8, readingWidth: 900, showLineNumbers: true });
  expect(getEditorPreferences()).toMatchObject({
    fontSize: 16,
    lineHeight: 1.8,
    readingWidth: 900,
    showLineNumbers: true,
  });

  // 非法存储值回退默认；越界值夹到最近合法选项。
  window.localStorage.setItem(
    'touchstone.editor',
    JSON.stringify({
      defaultView: 'weird',
      fontSize: 99,
      lineHeight: 1,
      showLineNumbers: 'yes',
      readingWidth: 10,
    }),
  );
  expect(getEditorPreferences()).toEqual(EDITOR_DEFAULT);
  window.localStorage.setItem('touchstone.editor', 'not-json');
  expect(getEditorPreferences().fontSize).toBe(14);

  applyEditorPreferences(getEditorPreferences(), document.documentElement);
  expect(document.documentElement.style.getPropertyValue('--editor-font-size')).toBe('14px');
  expect(document.documentElement.style.getPropertyValue('--editor-line-height')).toBe('1.65');
  expect(document.documentElement.style.getPropertyValue('--reading-width')).toBe('780px');
  applyEditorPreferences(getEditorPreferences(), null);
});

test('编辑面板修改默认视图、字号、行高、栏宽与行号，并即时更新预览', async () => {
  window.localStorage.setItem('touchstone.view', 'read');
  render(<EditorPanel />);
  expect(screen.getByTestId('editor-preview').style.fontSize).toBe('14px');
  expect(screen.getByTestId('editor-preview').style.lineHeight).toBe('1.65');

  await userEvent.click(screen.getByRole('radio', { name: '阅读' }));
  expect(getEditorPreferences().defaultView).toBe('read');
  expect(window.localStorage.getItem('touchstone.view')).toBeNull();

  await userEvent.selectOptions(screen.getByLabelText('编辑字号'), '16');
  await userEvent.selectOptions(screen.getByLabelText('编辑行高'), '1.8');
  await userEvent.selectOptions(screen.getByLabelText('阅读栏宽'), '900');
  expect(screen.getByTestId('editor-preview')).toHaveTextContent('1');
  await userEvent.click(screen.getByRole('checkbox', { name: '显示编辑区行号' }));
  expect(getEditorPreferences()).toEqual({
    defaultView: 'read',
    fontSize: 16,
    lineHeight: 1.8,
    showLineNumbers: false,
    readingWidth: 900,
  });
  expect(screen.getByTestId('editor-preview').style.fontSize).toBe('16px');
  expect(screen.getByTestId('editor-preview').style.lineHeight).toBe('1.8');
  expect(screen.getByTestId('editor-preview')).not.toHaveTextContent('1');

  await userEvent.click(screen.getByRole('checkbox', { name: '显示编辑区行号' }));
  expect(getEditorPreferences().showLineNumbers).toBe(true);
  expect(screen.getByTestId('editor-preview')).toHaveTextContent('1');
});

test('useEditorPreferences 订阅变更；applyEditorPreferences 无 root 时跳过', async () => {
  let renderCount = 0;
  function Probe() {
    renderCount += 1;
    const prefs = useEditorPreferences();
    return <span data-testid="editor-probe">{prefs.fontSize}</span>;
  }
  render(<Probe />);
  expect(screen.getByTestId('editor-probe')).toHaveTextContent('14');
  act(() => setEditorPreferences({ fontSize: 12 }));
  expect(screen.getByTestId('editor-probe')).toHaveTextContent('12');
  expect(renderCount).toBeGreaterThanOrEqual(2);
  applyEditorPreferences(getEditorPreferences(), null);
});

test('RAG 召回条数默认 8，保存时夹在 1–20 并写入本地存储；坏存储回退默认', () => {
  expect(loadRagTopK()).toBe(8);
  expect(saveRagTopK(12)).toBe(12);
  expect(loadRagTopK()).toBe(12);
  expect(saveRagTopK(0)).toBe(1);
  expect(loadRagTopK()).toBe(1);
  expect(saveRagTopK(999)).toBe(20);
  expect(loadRagTopK()).toBe(20);
  expect(saveRagTopK(3.9)).toBe(3);
  window.localStorage.setItem('touchstone.rag.topn', 'not-a-number');
  expect(loadRagTopK()).toBe(8);
  const throwing = memoryStorage();
  vi.spyOn(throwing, 'getItem').mockImplementation(() => {
    throw new Error('denied');
  });
  vi.spyOn(throwing, 'setItem').mockImplementation(() => {
    throw new Error('denied');
  });
  expect(loadRagTopK(throwing)).toBe(8);
  expect(saveRagTopK(5, throwing)).toBe(5);
});

test('目录自动标签默认末级，可保存完整路径并通知订阅者；坏存储回退默认', () => {
  expect(loadDirectoryTagMode()).toBe('leaf');
  let notified = 0;
  const unsubscribe = subscribeRagPrefs(() => {
    notified += 1;
  });
  expect(saveDirectoryTagMode('full')).toBe('full');
  expect(loadDirectoryTagMode()).toBe('full');
  expect(notified).toBe(1);
  expect(saveDirectoryTagMode('leaf')).toBe('leaf');
  expect(notified).toBe(2);
  unsubscribe();
  saveDirectoryTagMode('full');
  expect(notified).toBe(2);
  window.localStorage.setItem('touchstone.rag.directoryTagMode', 'bogus');
  expect(loadDirectoryTagMode()).toBe('leaf');
  const throwing = memoryStorage();
  vi.spyOn(throwing, 'getItem').mockImplementation(() => {
    throw new Error('denied');
  });
  vi.spyOn(throwing, 'setItem').mockImplementation(() => {
    throw new Error('denied');
  });
  expect(loadDirectoryTagMode(throwing)).toBe('leaf');
  expect(saveDirectoryTagMode('full', throwing)).toBe('full');
});

test('设置打开事件能把指定页面带给订阅者，退订后不再响应', () => {
  const seen: SettingsPage[] = [];
  const unsubscribe = subscribeOpenSettings((page) => seen.push(page));
  requestOpenSettings('import');
  requestOpenSettings('rag');
  unsubscribe();
  requestOpenSettings('diagnostics');
  expect(seen).toEqual(['import', 'rag']);

  // 没有 detail 的事件被忽略。
  window.dispatchEvent(new CustomEvent('touchstone:open-settings'));
  expect(seen).toEqual(['import', 'rag']);
});

test('设置快捷入口带上目标分组派发事件，便于笔记与知识库页直达', async () => {
  const seen: SettingsPage[] = [];
  const unsubscribe = subscribeOpenSettings((page) => seen.push(page));
  render(<SettingsShortcut page="rag" label="知识库设置" />);
  await userEvent.click(screen.getByRole('button', { name: '知识库设置' }));
  expect(seen).toEqual(['rag']);
  unsubscribe();
});

test('本地存储读取抛错时外观偏好安全回落默认值', () => {
  const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  try {
    expect(getAppearancePreferences()).toEqual(LIGHT_DEFAULT);
  } finally {
    spy.mockRestore();
  }
});
