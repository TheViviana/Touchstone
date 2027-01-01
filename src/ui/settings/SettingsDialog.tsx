import type {
  DiagnosticsService,
  ImageService,
  KnowledgeService,
  RagAdminService,
  SettingsService,
  SpeechService,
  SttService,
  UpdaterService,
} from '@services';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useT } from '../i18n/locale-context';
import { Icon } from '../shell/Icon';
import { SettingsDraftProvider, useSettingsDirtyPages } from './SettingsDrafts';
import { SettingsLeaveConfirm } from './SettingsLeaveConfirm';
import { SettingsPageBody } from './SettingsPageBody';
import { SettingsPrimaryTabs, type SettingsPrimaryTabItem } from './SettingsPrimaryTabs';
import { SettingsSearchBox, type SettingsSearchGroup } from './SettingsSearchBox';
import type { SettingsPage } from './settings-events';
import {
  SETTINGS_CONFIG_PAGES,
  SETTINGS_EFFECT_KEYS,
  SETTINGS_PAGES,
  SETTINGS_TABS,
  settingsTabForPage,
  type SettingsPageDef,
  type SettingsTabId,
} from './settings-pages';
import { searchSettings, type SettingsSearchResult } from './settings-search';
import { useConfigForm } from './useConfigForm';

interface PageView extends SettingsPageDef {
  label: string;
  hint: string;
  keywords: string;
  effectLabel: string;
}

interface JumpTarget {
  page: SettingsPage;
  anchor: string;
  tab?: string;
  nonce: number;
}

export interface SettingsDialogProps {
  page: SettingsPage;
  onPageChange: (page: SettingsPage) => void;
  onClose: () => void;
  settings?: SettingsService;
  diagnostics?: DiagnosticsService;
  knowledge?: KnowledgeService;
  ragAdmin?: RagAdminService;
  image?: ImageService;
  speech?: SpeechService;
  stt?: SttService;
  updater?: UpdaterService;
  /** 外链打开（错误帮助等）；未注入时不渲染「查看帮助」按钮。 */
  onOpenExternal?: (url: string) => void;
  onClearChats?: () => void;
}

const TABBABLE_SELECTOR = 'button, [href], input, select, textarea, [tabindex]';
const noop = () => {};
/** 居中模态设置窗口：顶部搜索 + 6 个一级分区页签，分区内直接纵向展示各小节设置。 */
export function SettingsDialog(props: SettingsDialogProps) {
  return (
    <SettingsDraftProvider>
      <SettingsDialogBody {...props} />
    </SettingsDraftProvider>
  );
}

function SettingsDialogBody({
  page,
  onPageChange,
  onClose,
  settings,
  diagnostics,
  knowledge,
  ragAdmin,
  image,
  speech,
  stt,
  updater,
  onOpenExternal,
  onClearChats,
}: SettingsDialogProps) {
  const t = useT();
  const [query, setQuery] = useState('');
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [activeResult, setActiveResult] = useState(0);
  const [jump, setJump] = useState<JumpTarget | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const confirmOpenRef = useRef(confirmClose);
  const requestCloseRef = useRef<() => void>(noop);
  const closePopoverRef = useRef<() => void>(noop);
  const openSearchRef = useRef<() => void>(noop);
  confirmOpenRef.current = confirmClose;
  const configForm = useConfigForm(settings);
  const localDirtyPages = useSettingsDirtyPages();

  const lastTabPage = useRef<Partial<Record<SettingsTabId, SettingsPage>>>({});
  const pages = useMemo<PageView[]>(
    () =>
      SETTINGS_PAGES.map((definition) => ({
        ...definition,
        label: t(definition.labelKey),
        hint: t(definition.hintKey),
        keywords: t(definition.keywordsKey),
        effectLabel: t(SETTINGS_EFFECT_KEYS[definition.effect]),
      })),
    [t],
  );

  const active = pages.find((item) => item.id === page) ?? (pages[0] as PageView);
  const activeTab = settingsTabForPage(active.id);
  const tabPages = pages.filter((item) => activeTab.pages.includes(item.id));

  const dirtyPages = useMemo<ReadonlySet<SettingsPage>>(() => {
    if (!configForm.dirty) return localDirtyPages;
    const next = new Set(localDirtyPages);
    for (const id of SETTINGS_CONFIG_PAGES) next.add(id);
    return next;
  }, [localDirtyPages, configForm.dirty]);
  const hasDirty = dirtyPages.size > 0;

  const tabItems = useMemo<SettingsPrimaryTabItem[]>(
    () =>
      SETTINGS_TABS.map((tab) => ({
        id: tab.id,
        label: t(tab.labelKey),
        icon: tab.icon,
        dirty: tab.pages.some((id) => dirtyPages.has(id)),
      })),
    [dirtyPages, t],
  );

  useEffect(() => {
    lastTabPage.current[activeTab.id] = active.id;
  }, [active.id, activeTab.id]);

  requestCloseRef.current = () => {
    if (hasDirty) setConfirmClose(true);
    else onClose();
  };
  closePopoverRef.current = () => setPopoverOpen(false);
  openSearchRef.current = () => {
    if (confirmOpenRef.current) return;
    if (query.trim() !== '') setPopoverOpen(true);
    searchRef.current?.focus();
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.focus();
    const onPointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Node;
      if (!dialogRef.current?.contains(target)) {
        requestCloseRef.current();
        return;
      }
      if (
        !confirmOpenRef.current &&
        searchBoxRef.current &&
        !searchBoxRef.current.contains(target)
      ) {
        closePopoverRef.current();
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Tab' || !dialog) return;
      const confirm = confirmOpenRef.current
        ? dialog.querySelector<HTMLElement>('[role="alertdialog"]')
        : null;
      const scope = confirm ?? dialog;
      const items = Array.from(scope.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)).filter(
        (element) =>
          !element.hasAttribute('disabled') &&
          element.getAttribute('aria-hidden') !== 'true' &&
          element.closest('[hidden]') === null &&
          element.tabIndex >= 0,
      );
      const first = items[0] as HTMLElement;
      const last = items[items.length - 1] as HTMLElement;
      const current = document.activeElement;
      const outside = current === dialog || !scope.contains(current);
      if (event.shiftKey) {
        if (current === first || outside) {
          event.preventDefault();
          last.focus();
        }
      } else if (current === last || outside) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Escape') return;
      if (confirmOpenRef.current) {
        event.preventDefault();
        setConfirmClose(false);
        return;
      }
      if (query !== '') {
        event.preventDefault();
        setQuery('');
        setPopoverOpen(false);
        setActiveResult(0);
        return;
      }
      requestCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [query]);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      const typing = Boolean(
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable),
      );
      const combo = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
      const slash =
        event.key === '/' && !typing && !event.metaKey && !event.ctrlKey && !event.altKey;
      if (!combo && !slash) return;
      event.preventDefault();
      openSearchRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const normalized = query.trim();
  const results = useMemo(
    () => (normalized === '' ? [] : searchSettings(t, normalized)),
    [normalized, t],
  );
  const resultGroups = useMemo<SettingsSearchGroup[]>(() => {
    const grouped = new Map<string, SettingsSearchResult[]>();
    for (const result of results) {
      const list = grouped.get(result.groupLabel);
      if (list) list.push(result);
      else grouped.set(result.groupLabel, [result]);
    }
    return [...grouped.entries()].map(([label, items]) => ({ label, items }));
  }, [results]);
  const activeSearchResult =
    results.length > 0
      ? (results[Math.min(activeResult, results.length - 1)] as SettingsSearchResult)
      : null;

  function resetSearch(): void {
    setQuery('');
    setPopoverOpen(false);
    setActiveResult(0);
  }

  function jumpTo(result: SettingsSearchResult): void {
    onPageChange(result.page);
    setJump({
      page: result.page,
      anchor: result.anchor,
      ...(result.tab ? { tab: result.tab } : {}),
      nonce: Date.now(),
    });
    resetSearch();
  }

  function selectTab(tabId: SettingsTabId): void {
    resetSearch();
    setJump(null);
    const tab = SETTINGS_TABS.find((item) => item.id === tabId) as (typeof SETTINGS_TABS)[number];
    const remembered = lastTabPage.current[tab.id];
    const next =
      remembered && tab.pages.includes(remembered) ? remembered : (tab.pages[0] as SettingsPage);
    lastTabPage.current[tab.id] = next;
    onPageChange(next);
  }

  useEffect(() => {
    if (!jump || active.id !== jump.page) return;
    let cancelled = false;
    let frame = 0;
    let highlightTimer = 0;
    let tries = 0;
    const attempt = () => {
      if (cancelled) return;
      const dialog = dialogRef.current;
      const target = dialog?.querySelector<HTMLElement>(`[data-search-anchor="${jump.anchor}"]`);
      if (!target) {
        tries += 1;
        if (tries < 30) frame = requestAnimationFrame(attempt);
        return;
      }
      target.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      target.classList.add('settings-jump-highlight');
      highlightTimer = window.setTimeout(() => {
        target.classList.remove('settings-jump-highlight');
      }, 1800);
    };
    frame = requestAnimationFrame(attempt);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      if (highlightTimer) window.clearTimeout(highlightTimer);
    };
  }, [jump, active.id]);

  const onSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    const count = results.length;
    if (event.key === 'ArrowDown') {
      if (count > 0) {
        event.preventDefault();
        setPopoverOpen(true);
        setActiveResult((previous) => (Math.min(previous, count - 1) + 1) % count);
      }
      return;
    }
    if (event.key === 'ArrowUp') {
      if (count > 0) {
        event.preventDefault();
        setPopoverOpen(true);
        setActiveResult((previous) => (Math.min(previous, count - 1) - 1 + count) % count);
      }
      return;
    }
    if (event.key === 'Enter' && activeSearchResult) {
      event.preventDefault();
      jumpTo(activeSearchResult);
    } else if (event.key === 'Escape' && query !== '') {
      event.preventDefault();
      event.stopPropagation();
      resetSearch();
    }
  };

  const jumpTab = jump && jump.page === active.id ? jump.tab : undefined;
  const jumpNonce = jump && jump.page === active.id ? jump.nonce : undefined;
  const title = t('settings.dialog.title');

  return (
    <div className="settings-overlay" data-testid="settings-overlay">
      <div
        className="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={dialogRef}
        tabIndex={-1}
        data-testid="settings-dialog"
      >
        <header className="settings-topbar">
          <div className="settings-topbar__lead">
            <span className="settings-topbar__mark" aria-hidden="true">
              <Icon name="sliders" size={14} />
            </span>
            <p className="settings-topbar__title">{title}</p>
          </div>
          <SettingsSearchBox
            inputRef={searchRef}
            wrapRef={searchBoxRef}
            query={query}
            open={popoverOpen}
            groups={resultGroups}
            activeId={activeSearchResult?.id ?? null}
            onQueryChange={(value) => {
              setQuery(value);
              setPopoverOpen(value.trim() !== '');
              setActiveResult(0);
            }}
            onFocus={() => {
              if (query.trim() !== '') setPopoverOpen(true);
            }}
            onKeyDown={onSearchKeyDown}
            onClear={() => {
              resetSearch();
              searchRef.current?.focus();
            }}
            onPick={jumpTo}
          />
        </header>
        <SettingsPrimaryTabs
          tabs={tabItems}
          activeId={activeTab.id}
          onSelect={selectTab}
          ariaLabel={t('settings.dialog.tabsAria')}
        />
        <section className="settings-main">
          <SettingsPageBody
            tabId={activeTab.id}
            pages={tabPages}
            activeId={active.id}
            dirtyPages={dirtyPages}
            settings={settings}
            diagnostics={diagnostics}
            knowledge={knowledge}
            ragAdmin={ragAdmin}
            image={image}
            speech={speech}
            stt={stt}
            updater={updater}
            onOpenExternal={onOpenExternal}
            onClearChats={onClearChats}
            config={configForm}
            jumpTab={jumpTab}
            jumpNonce={jumpNonce}
          />
        </section>
        {confirmClose ? (
          <SettingsLeaveConfirm onCancel={() => setConfirmClose(false)} onDiscard={onClose} />
        ) : null}
      </div>
    </div>
  );
}
