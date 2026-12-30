import type { MessageKey } from '@kernel';
import { useEffect, useSyncExternalStore } from 'react';
import { readPref, writePref } from './prefs';

export type ThemePreference = 'light' | 'dark' | 'system';
export type AccentId = 'orange' | 'crimson' | 'gold' | 'moss' | 'mist' | 'violet';
export type SecondaryId = 'blue' | 'teal' | 'rose' | 'gold' | 'slate' | 'violet';
export type ViewPreference = 'edit' | 'split' | 'read';

export interface AccentPreset {
  id: AccentId;
  labelKey: MessageKey;
  light: { accent: string; hover: string; ink: string; on: string };
  dark: { accent: string; hover: string; ink: string; on: string };
}

export interface SecondaryPreset {
  id: SecondaryId;
  labelKey: MessageKey;
  light: string;
  dark: string;
}

export interface AppearancePreferences {
  theme: ThemePreference;
  accent: AccentId;
  secondary: SecondaryId;
  material: boolean;
}

export interface EditorPreferences {
  defaultView: ViewPreference;
  fontSize: number;
  lineHeight: number;
  showLineNumbers: boolean;
  readingWidth: number;
}

export const ACCENT_PRESETS: readonly AccentPreset[] = [
  {
    id: 'orange',
    labelKey: 'settings.appearance.accent.orange',
    light: { accent: '#a85108', hover: '#8d4104', ink: '#934606', on: '#ffffff' },
    dark: { accent: '#efba7d', hover: '#f6cc9d', ink: '#f2c18b', on: '#36200c' },
  },
  {
    id: 'crimson',
    labelKey: 'settings.appearance.accent.crimson',
    light: { accent: '#a32633', hover: '#87202c', ink: '#93232f', on: '#ffffff' },
    dark: { accent: '#f29aa3', hover: '#f7b3ba', ink: '#f2a3ab', on: '#3b0d12' },
  },
  {
    id: 'gold',
    labelKey: 'settings.appearance.accent.gold',
    light: { accent: '#8a6410', hover: '#73520a', ink: '#7a590e', on: '#ffffff' },
    dark: { accent: '#e7c26f', hover: '#efd28f', ink: '#e8c77f', on: '#2e2308' },
  },
  {
    id: 'moss',
    labelKey: 'settings.appearance.accent.moss',
    light: { accent: '#3d6b3f', hover: '#325836', ink: '#38623a', on: '#ffffff' },
    dark: { accent: '#8dc58f', hover: '#a5d6a7', ink: '#94ca96', on: '#102b12' },
  },
  {
    id: 'mist',
    labelKey: 'settings.appearance.accent.mist',
    light: { accent: '#2f5fc4', hover: '#274fa6', ink: '#2b57b3', on: '#ffffff' },
    dark: { accent: '#9db7ff', hover: '#b5c9ff', ink: '#a7bfff', on: '#101c3a' },
  },
  {
    id: 'violet',
    labelKey: 'settings.appearance.accent.violet',
    light: { accent: '#6844b0', hover: '#573894', ink: '#5d3da0', on: '#ffffff' },
    dark: { accent: '#c0a4f5', hover: '#d0b9fa', ink: '#c7aef7', on: '#211338' },
  },
];

export const SECONDARY_PRESETS: readonly SecondaryPreset[] = [
  { id: 'blue', labelKey: 'settings.appearance.secondary.blue', light: '#2f5fc4', dark: '#9ab6ff' },
  { id: 'teal', labelKey: 'settings.appearance.secondary.teal', light: '#0f766e', dark: '#75d5cb' },
  { id: 'rose', labelKey: 'settings.appearance.secondary.rose', light: '#a93670', dark: '#eca0c2' },
  { id: 'gold', labelKey: 'settings.appearance.secondary.gold', light: '#8a6a12', dark: '#efbf62' },
  {
    id: 'slate',
    labelKey: 'settings.appearance.secondary.slate',
    light: '#5b6675',
    dark: '#aab4c3',
  },
  {
    id: 'violet',
    labelKey: 'settings.appearance.secondary.violet',
    light: '#6b4bb8',
    dark: '#bda2ff',
  },
];

export const EDITOR_FONT_SIZES = [12, 13, 14, 15, 16] as const;
export const EDITOR_LINE_HEIGHTS = [1.5, 1.65, 1.8] as const;
export const READING_WIDTHS = [680, 780, 900] as const;

const KEYS = {
  theme: 'touchstone.theme',
  accent: 'touchstone.accent',
  secondary: 'touchstone.secondary',
  material: 'touchstone.material',
  editor: 'touchstone.editor',
} as const;

const DEFAULT_APPEARANCE: AppearancePreferences = {
  theme: 'light',
  accent: 'orange',
  secondary: 'blue',
  material: false,
};

const DEFAULT_EDITOR: EditorPreferences = {
  defaultView: 'edit',
  fontSize: 14,
  lineHeight: 1.65,
  showLineNumbers: true,
  readingWidth: 780,
};

function read(key: string): string | null {
  return readPref(key);
}

function write(key: string, value: string): void {
  // 隐私模式等不可写场景不影响当前会话生效。
  writePref(key, value);
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function parseAppearance(): { raw: string; value: AppearancePreferences } {
  const storedTheme = read(KEYS.theme);
  const storedAccent = read(KEYS.accent);
  const storedSecondary = read(KEYS.secondary);
  const storedMaterial = read(KEYS.material);
  // 兼容无存储时沿用根节点已有主题（启动早期由外壳写入）。默认浅色（ADR 0019）。
  const fallbackTheme: ThemePreference =
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'
      ? 'dark'
      : 'light';
  const raw = [
    storedTheme ?? `dataset:${fallbackTheme}`,
    storedAccent,
    storedSecondary,
    storedMaterial,
  ].join('|');
  return {
    raw,
    value: {
      theme: oneOf(storedTheme, ['light', 'dark', 'system'], fallbackTheme),
      accent: oneOf(
        storedAccent,
        ACCENT_PRESETS.map((item) => item.id),
        'orange',
      ),
      secondary: oneOf(
        storedSecondary,
        SECONDARY_PRESETS.map((item) => item.id),
        'blue',
      ),
      material: storedMaterial === 'on',
    },
  };
}

function parseEditor(): { raw: string; value: EditorPreferences } {
  const raw = read(KEYS.editor) ?? '';
  let parsed: Record<string, unknown>;
  try {
    parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    parsed = {};
  }
  const fontSize = Number(parsed.fontSize);
  const lineHeight = Number(parsed.lineHeight);
  const readingWidth = Number(parsed.readingWidth);
  return {
    raw,
    value: {
      defaultView: oneOf(parsed.defaultView, ['edit', 'split', 'read'], 'edit'),
      fontSize: (EDITOR_FONT_SIZES as readonly number[]).includes(fontSize)
        ? fontSize
        : DEFAULT_EDITOR.fontSize,
      lineHeight: (EDITOR_LINE_HEIGHTS as readonly number[]).includes(lineHeight)
        ? lineHeight
        : DEFAULT_EDITOR.lineHeight,
      showLineNumbers:
        typeof parsed.showLineNumbers === 'boolean'
          ? parsed.showLineNumbers
          : DEFAULT_EDITOR.showLineNumbers,
      readingWidth: (READING_WIDTHS as readonly number[]).includes(readingWidth)
        ? readingWidth
        : DEFAULT_EDITOR.readingWidth,
    },
  };
}

const listeners = new Set<() => void>();
let appearanceCache = parseAppearance();
let editorCache = parseEditor();

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function appearanceSnapshot(): AppearancePreferences {
  const next = parseAppearance();
  if (next.raw !== appearanceCache.raw) appearanceCache = next;
  return appearanceCache.value;
}

function editorSnapshot(): EditorPreferences {
  const next = parseEditor();
  if (next.raw !== editorCache.raw) editorCache = next;
  return editorCache.value;
}

export function useAppearancePreferences(): AppearancePreferences {
  return useSyncExternalStore(subscribe, appearanceSnapshot, () => DEFAULT_APPEARANCE);
}

export function getAppearancePreferences(): AppearancePreferences {
  return appearanceSnapshot();
}

export function getEditorPreferences(): EditorPreferences {
  return editorSnapshot();
}

export function useEditorPreferences(): EditorPreferences {
  const prefs = useSyncExternalStore(subscribe, editorSnapshot, () => DEFAULT_EDITOR);
  useEffect(() => {
    applyEditorPreferences(prefs);
  }, [prefs]);
  return prefs;
}

export function setAppearancePreferences(patch: Partial<AppearancePreferences>): void {
  const current = appearanceSnapshot();
  const next = { ...current, ...patch };
  write(KEYS.theme, next.theme);
  write(KEYS.accent, next.accent);
  write(KEYS.secondary, next.secondary);
  write(KEYS.material, next.material ? 'on' : 'off');
  appearanceCache = parseAppearance();
  emit();
}

export function setEditorPreferences(patch: Partial<EditorPreferences>): void {
  const next = { ...editorSnapshot(), ...patch };
  write(KEYS.editor, JSON.stringify(next));
  editorCache = parseEditor();
  emit();
}

export function applyAppearance(
  prefs: AppearancePreferences,
  resolvedTheme: 'light' | 'dark',
  root: HTMLElement | null = typeof document === 'undefined' ? null : document.documentElement,
): void {
  if (!root) return;
  root.dataset.theme = resolvedTheme;
  root.dataset.material = prefs.material ? 'on' : 'off';
  const accentEntry =
    ACCENT_PRESETS.find((item) => item.id === prefs.accent) ?? (ACCENT_PRESETS[0] as AccentPreset);
  const accent = accentEntry[resolvedTheme];
  const secondary =
    SECONDARY_PRESETS.find((item) => item.id === prefs.secondary) ??
    (SECONDARY_PRESETS[0] as SecondaryPreset);
  const secondaryColor = resolvedTheme === 'dark' ? secondary.dark : secondary.light;
  root.style.setProperty('--accent', accent.accent);
  root.style.setProperty('--accent-hover', accent.hover);
  root.style.setProperty('--accent-ink', accent.ink);
  root.style.setProperty('--on-accent', accent.on);
  root.style.setProperty('--line-focus', accent.accent);
  root.style.setProperty('--accent-2', secondaryColor);
  root.style.setProperty('--accent-2-ink', secondaryColor);
  root.style.setProperty(
    '--accent-2-soft',
    `color-mix(in srgb, ${secondaryColor} ${resolvedTheme === 'dark' ? 18 : 12}%, transparent)`,
  );
}

export function applyEditorPreferences(
  prefs: EditorPreferences,
  root: HTMLElement | null = typeof document === 'undefined' ? null : document.documentElement,
): void {
  if (!root) return;
  root.style.setProperty('--editor-font-size', `${prefs.fontSize}px`);
  root.style.setProperty('--editor-line-height', String(prefs.lineHeight));
  root.style.setProperty('--reading-width', `${prefs.readingWidth}px`);
  root.style.setProperty('--reading-font-size', `${prefs.fontSize}px`);
  root.style.setProperty('--reading-line-height', String(prefs.lineHeight));
}
