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
import { useEffect, useRef, useState } from 'react';
import { useLocale, useT } from '../i18n/locale-context';
import { ErrorBanner } from '../shell/ErrorBanner';
import { errorHelpHandler } from '../shell/error-help';
import type { IconName } from '../shell/Icon';
import { useServices } from '../shell/services-context';
import { AppearancePanel } from './AppearancePanel';
import { ChatPrefsPanel } from './ChatPrefsPanel';
import { useChatPrefsForm } from './chat-prefs-form';
import { DataMaintenance } from './DataMaintenance';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { EditorPanel } from './EditorPanel';
import { GeneralPanel } from './GeneralPanel';
import { ImagePanel } from './ImagePanel';
import { ImportPanel } from './ImportPanel';
import { ModelsPanel } from './ModelsPanel';
import { PromptsPanel } from './PromptsPanel';
import { RagPanel } from './RagPanel';
import { SettingsPageHeader } from './SettingsPageHeader';
import { useSettingsDirty } from './SettingsDrafts';
import { SettingsSaveBar } from './SettingsSaveBar';
import { SkillsPanel } from './SkillsPanel';
import { SpeechPanel } from './SpeechPanel';
import type { SettingsPage } from './settings-events';
import { SETTINGS_CONFIG_PAGES, type SettingsEffect, type SettingsTabId } from './settings-pages';
import { TasksPanel } from './TasksPanel';
import { scopeConfigForm, type ConfigFormState } from './useConfigForm';

export interface SettingsSectionPage {
  id: SettingsPage;
  icon: IconName;
  label: string;
  hint: string;
  effect: SettingsEffect;
  effectLabel: string;
}

export interface SettingsPageBodyProps {
  tabId: SettingsTabId;
  pages: readonly SettingsSectionPage[];
  activeId: SettingsPage;
  dirtyPages: ReadonlySet<SettingsPage>;
  settings?: SettingsService;
  diagnostics?: DiagnosticsService;
  knowledge?: KnowledgeService;
  ragAdmin?: RagAdminService;
  image?: ImageService;
  speech?: SpeechService;
  stt?: SttService;
  updater?: UpdaterService;
  onOpenExternal?: (url: string) => void;
  onClearChats?: () => void;
  config: ConfigFormState;
  jumpTab?: string;
  jumpNonce?: number;
}

/** 分区内容：当前分区内全部小节直接纵向展示，每节只保留紧凑标题与设置本体。 */
export function SettingsPageBody({
  tabId,
  pages,
  activeId,
  dirtyPages,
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
  config,
  jumpTab,
  jumpNonce,
}: SettingsPageBodyProps) {
  const t = useT();
  const locale = useLocale();
  const { modelRouting } = useServices();
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const chatPrefs = useChatPrefsForm(locale, 'generation');
  const [aiMessage, setAiMessage] = useState('');
  useSettingsDirty('chat', chatPrefs.dirty);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const target = body.querySelector<HTMLElement>(`[data-page-section="${activeId}"]`);
    target?.scrollIntoView?.({ block: 'start' });
  }, [activeId, tabId]);

  const jumpProps = (id: SettingsPage) => (activeId === id ? { jumpTab, jumpNonce } : {});

  const primaryConfigPage = pages.find((page) => SETTINGS_CONFIG_PAGES.includes(page.id))?.id;
  const hasConfigPages = primaryConfigPage !== undefined;
  const configLoadFailed = config.values === null && config.error !== '';
  const panelConfig = (id: SettingsPage) => scopeConfigForm(config, id, id === primaryConfigPage);

  async function saveConfig(): Promise<void> {
    const saved = await config.save();
    if (!saved) return;
    modelRouting.save({
      chat: saved.routeChatModel,
      writing: saved.routeWritingModel,
      translate: saved.routeTranslateModel,
    });
  }

  async function saveAiTab(): Promise<void> {
    const parts: string[] = [];
    if (config.dirty || (config.values !== null && config.error)) {
      const saved = await config.save();
      if (!saved) return;
      modelRouting.save({
        chat: saved.routeChatModel,
        writing: saved.routeWritingModel,
        translate: saved.routeTranslateModel,
      });
      parts.push(t('common.configForm.saved'));
    }
    if (chatPrefs.dirty) {
      const time = chatPrefs.save();
      parts.push(t('settings.models.chatPrefs.savedAt', { time }));
    }
    setAiMessage(parts.join(' · '));
  }

  function discardAiTab(): void {
    if (config.dirty) config.discard();
    if (chatPrefs.dirty) chatPrefs.discard();
    setAiMessage('');
  }

  const renderPanel = (id: SettingsPage) => {
    switch (id) {
      case 'language':
        return <GeneralPanel />;
      case 'appearance':
        return <AppearancePanel />;
      case 'editor':
        return <EditorPanel />;
      case 'models':
        return (
          <ModelsPanel
            settings={settings}
            diagnostics={diagnostics}
            config={panelConfig('models')}
          />
        );
      case 'tasks':
        return (
          <TasksPanel
            settings={settings}
            config={panelConfig('tasks')}
            hideUnavailable={configLoadFailed && id !== primaryConfigPage}
          />
        );
      case 'chat':
        return <ChatPrefsPanel form={chatPrefs} />;
      case 'rag':
        return (
          <RagPanel
            knowledge={knowledge}
            ragAdmin={ragAdmin}
            config={panelConfig('rag')}
            onOpenExternal={onOpenExternal}
          />
        );
      case 'import':
        return (
          <ImportPanel
            settings={settings}
            diagnostics={diagnostics}
            config={panelConfig('import')}
            hideUnavailable={configLoadFailed && id !== primaryConfigPage}
          />
        );
      case 'image':
        return <ImagePanel settings={settings} image={image} config={panelConfig('image')} />;
      case 'speech':
        return (
          <SpeechPanel
            settings={settings}
            speech={speech}
            stt={stt}
            config={panelConfig('speech')}
            hideUnavailable={configLoadFailed && id !== primaryConfigPage}
            {...jumpProps('speech')}
          />
        );
      case 'prompts':
        return <PromptsPanel {...jumpProps('prompts')} />;
      case 'skills':
        return <SkillsPanel />;
      case 'diagnostics':
        return diagnostics ? (
          <div data-testid="settings-panel-diagnostics">
            <DiagnosticsPanel
              diagnostics={diagnostics}
              updater={updater}
              ragAdmin={ragAdmin}
              onOpenExternal={onOpenExternal}
              onClearChats={onClearChats}
              {...jumpProps('diagnostics')}
            />
          </div>
        ) : (
          <div className="settings-panel" data-testid="settings-panel-diagnostics">
            <p className="settings-hint">{t('settings.dialog.diagnosticsUnavailable')}</p>
            <DataMaintenance onClearChats={onClearChats} />
          </div>
        );
      default:
        return null;
    }
  };

  const renderSection = (page: SettingsSectionPage) => (
    <section
      key={page.id}
      className="settings-section"
      data-page-section={page.id}
      data-testid={`settings-section-${page.id}`}
    >
      <SettingsPageHeader
        icon={page.icon}
        label={page.label}
        hint={page.hint}
        effect={page.effect}
        effectLabel={page.effectLabel}
        dirty={dirtyPages.has(page.id)}
      />
      {renderPanel(page.id)}
    </section>
  );
  const isConfigPage = (page: SettingsSectionPage) => SETTINGS_CONFIG_PAGES.includes(page.id);
  const combinedAiBar = tabId === 'ai';
  const configSections = pages.filter(isConfigPage);
  const otherSections = pages.filter((page) => !isConfigPage(page));
  const groupedSections = combinedAiBar ? pages : configSections;
  const trailingSections = combinedAiBar ? [] : otherSections;
  const barDirty = config.dirty || (combinedAiBar && chatPrefs.dirty);
  const barMessage = combinedAiBar ? aiMessage : config.message;
  const barError =
    config.values !== null && config.error ? (
      <ErrorBanner
        message={config.error}
        code={config.errorCode || undefined}
        detail={config.errorDetail || undefined}
        onHelp={errorHelpHandler(config.errorCode, onOpenExternal)}
      />
    ) : null;
  const barSaveLabel =
    combinedAiBar && !config.dirty && chatPrefs.dirty
      ? t('settings.models.chatPrefs.save')
      : t('settings.savebar.save');

  return (
    <div
      className={`settings-main__body settings-main__body--${tabId}`}
      data-settings-tab={tabId}
      id="settings-main-body"
      ref={bodyRef}
    >
      {hasConfigPages ? (
        <div className="settings-config-group">
          <div className="settings-config-group__sections">
            {groupedSections.map(renderSection)}
          </div>
          {config.values !== null || (combinedAiBar && (chatPrefs.dirty || aiMessage !== '')) ? (
            <SettingsSaveBar
              dirty={barDirty}
              saving={config.saving}
              message={barMessage}
              error={barError}
              onSave={() => void (combinedAiBar ? saveAiTab() : saveConfig())}
              onDiscard={combinedAiBar ? discardAiTab : config.discard}
              saveLabel={barSaveLabel}
              testId="settings-config-save"
            />
          ) : null}
        </div>
      ) : null}
      {trailingSections.map(renderSection)}
    </div>
  );
}
