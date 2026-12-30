import type { MessageKey } from '@kernel';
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
import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../i18n/locale-context';
import { Icon } from '../shell/Icon';
import { AppearancePanel } from './AppearancePanel';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { EditorPanel } from './EditorPanel';
import { GeneralPanel } from './GeneralPanel';
import { ImagePanel } from './ImagePanel';
import { ImportPanel } from './ImportPanel';
import { ModelsPanel } from './ModelsPanel';
import { PromptsPanel } from './PromptsPanel';
import { RagPanel } from './RagPanel';
import { RoutingPanel } from './RoutingPanel';
import { SkillsPanel } from './SkillsPanel';
import { SpeechPanel } from './SpeechPanel';
import type { SettingsPage } from './settings-events';
import { useConfigForm } from './useConfigForm';

interface PageDef {
  id: SettingsPage;
  label: string;
  group: string;
  hint: string;
  keywords: string;
}

function buildSettingsPages(t: (key: MessageKey) => string): readonly PageDef[] {
  return [
    {
      id: 'general',
      label: t('settings.dialog.page.general.label'),
      group: t('settings.dialog.group.workspace'),
      hint: t('settings.dialog.page.general.hint'),
      keywords: t('settings.dialog.page.general.keywords'),
    },
    {
      id: 'appearance',
      label: t('settings.dialog.page.appearance.label'),
      group: t('settings.dialog.group.workspace'),
      hint: t('settings.dialog.page.appearance.hint'),
      keywords: t('settings.dialog.page.appearance.keywords'),
    },
    {
      id: 'editor',
      label: t('settings.dialog.page.editor.label'),
      group: t('settings.dialog.group.workspace'),
      hint: t('settings.dialog.page.editor.hint'),
      keywords: t('settings.dialog.page.editor.keywords'),
    },
    {
      id: 'models',
      label: t('settings.dialog.page.models.label'),
      group: t('settings.dialog.group.connections'),
      hint: t('settings.dialog.page.models.hint'),
      keywords: t('settings.dialog.page.models.keywords'),
    },
    {
      id: 'image',
      label: t('settings.dialog.page.image.label'),
      group: t('settings.dialog.group.connections'),
      hint: t('settings.dialog.page.image.hint'),
      keywords: t('settings.dialog.page.image.keywords'),
    },
    {
      id: 'speech',
      label: t('settings.dialog.page.speech.label'),
      group: t('settings.dialog.group.connections'),
      hint: t('settings.dialog.page.speech.hint'),
      keywords: t('settings.dialog.page.speech.keywords'),
    },
    {
      id: 'routing',
      label: t('settings.dialog.page.routing.label'),
      group: t('settings.dialog.group.connections'),
      hint: t('settings.dialog.page.routing.hint'),
      keywords: t('settings.dialog.page.routing.keywords'),
    },
    {
      id: 'rag',
      label: t('settings.dialog.page.rag.label'),
      group: t('settings.dialog.group.connections'),
      hint: t('settings.dialog.page.rag.hint'),
      keywords: t('settings.dialog.page.rag.keywords'),
    },
    {
      id: 'import',
      label: t('settings.dialog.page.import.label'),
      group: t('settings.dialog.group.connections'),
      hint: t('settings.dialog.page.import.hint'),
      keywords: t('settings.dialog.page.import.keywords'),
    },
    {
      id: 'prompts',
      label: t('settings.dialog.page.prompts.label'),
      group: t('settings.dialog.group.assistant'),
      hint: t('settings.dialog.page.prompts.hint'),
      keywords: t('settings.dialog.page.prompts.keywords'),
    },
    {
      id: 'skills',
      label: t('settings.dialog.page.skills.label'),
      group: t('settings.dialog.group.assistant'),
      hint: t('settings.dialog.page.skills.hint'),
      keywords: t('settings.dialog.page.skills.keywords'),
    },
    {
      id: 'diagnostics',
      label: t('settings.dialog.page.diagnostics.label'),
      group: t('settings.dialog.group.system'),
      hint: t('settings.dialog.page.diagnostics.hint'),
      keywords: t('settings.dialog.page.diagnostics.keywords'),
    },
  ];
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

/** 居中模态设置窗口：左侧分组导航 + 搜索，右侧卡片区；沿用 Touchstone 令牌。 */
export function SettingsDialog({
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
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const configForm = useConfigForm(settings);
  const pages = useMemo(() => buildSettingsPages(t), [t]);

  useEffect(() => {
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!dialogRef.current?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const normalized = query.trim().toLowerCase();
  const visiblePages = useMemo(
    () =>
      normalized
        ? pages.filter((item) =>
            `${item.label} ${item.hint} ${item.keywords}`.toLowerCase().includes(normalized),
          )
        : pages,
    [normalized, pages],
  );
  const active = pages.find((item) => item.id === page) ?? (pages[0] as PageDef);
  const groups = [...new Set(visiblePages.map((item) => item.group))];

  return (
    <div className="settings-overlay" data-testid="settings-overlay">
      <div
        className="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('settings.dialog.title')}
        ref={dialogRef}
        data-testid="settings-dialog"
      >
        <aside className="settings-nav" aria-label={t('settings.dialog.navGroupAria')}>
          <div className="settings-nav__head">
            <p className="settings-nav__title">{t('settings.dialog.title')}</p>
          </div>
          <div className="settings-nav__search">
            <Icon name="search" size={14} />
            <input
              className="input"
              aria-label={t('settings.dialog.searchPlaceholder')}
              placeholder={t('settings.dialog.searchPlaceholder')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="settings-nav__list">
            {groups.length === 0 ? (
              <p className="settings-hint">{t('settings.dialog.noMatches')}</p>
            ) : (
              groups.map((group) => (
                <div key={group} className="settings-nav__group">
                  <p className="settings-nav__group-title">{group}</p>
                  {visiblePages
                    .filter((item) => item.group === group)
                    .map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="settings-nav__item"
                        data-testid={`settings-nav-${item.id}`}
                        aria-current={page === item.id ? 'page' : undefined}
                        onClick={() => onPageChange(item.id)}
                      >
                        <span>{item.label}</span>
                        <span className="settings-nav__hint">{item.hint}</span>
                      </button>
                    ))}
                </div>
              ))
            )}
          </div>
        </aside>
        <section className="settings-main">
          <header className="settings-main__head">
            <div>
              <h2 className="settings-main__title">{active.label}</h2>
              <p className="settings-main__hint">{active.hint}</p>
            </div>
          </header>
          <div className="settings-main__body">
            {page === 'general' ? <GeneralPanel onClearChats={onClearChats} /> : null}
            {page === 'appearance' ? <AppearancePanel /> : null}
            {page === 'editor' ? <EditorPanel /> : null}
            {page === 'models' ? (
              <ModelsPanel settings={settings} diagnostics={diagnostics} config={configForm} />
            ) : null}
            {page === 'image' ? (
              <ImagePanel settings={settings} image={image} config={configForm} />
            ) : null}
            {page === 'speech' ? (
              <SpeechPanel settings={settings} speech={speech} stt={stt} config={configForm} />
            ) : null}
            {page === 'routing' ? <RoutingPanel settings={settings} config={configForm} /> : null}
            {page === 'rag' ? (
              <RagPanel
                knowledge={knowledge}
                ragAdmin={ragAdmin}
                config={configForm}
                onOpenExternal={onOpenExternal}
              />
            ) : null}
            {page === 'import' ? (
              <ImportPanel
                settings={settings}
                diagnostics={diagnostics}
                config={configForm}
                onOpenExternal={onOpenExternal}
              />
            ) : null}
            {page === 'prompts' ? <PromptsPanel /> : null}
            {page === 'skills' ? <SkillsPanel /> : null}
            {page === 'diagnostics' ? (
              diagnostics ? (
                <DiagnosticsPanel
                  diagnostics={diagnostics}
                  updater={updater}
                  ragAdmin={ragAdmin}
                  onOpenExternal={onOpenExternal}
                />
              ) : (
                <p className="settings-hint">{t('settings.dialog.diagnosticsUnavailable')}</p>
              )
            ) : null}
          </div>
          <footer className="settings-main__foot">
            <span>{t('settings.dialog.footer')}</span>
          </footer>
        </section>
      </div>
    </div>
  );
}
