import { useEffect, useState, useSyncExternalStore } from 'react';
import { shouldShowOnboarding, toTouchstoneError, translate } from '@kernel';
import type {
  AppConfigValues,
  AskService,
  DiagnosticsService,
  ImageService,
  JobQueue,
  KnowledgeService,
  IntegrityReport,
  PanoramaService,
  RagAdminService,
  SettingsService,
  SpeechService,
  SttService,
  UpdaterService,
} from '@services';
import { createChatSessionStore } from '@services';
import type { ChatHistoryStore } from '@services';
import { ChatView } from './chat/ChatView';
import { KnowledgeView } from './knowledge/KnowledgeView';
import { findNoteForDocument, tagsForIndexedDocument } from './knowledge/doc-tags';
import { navigate, useAppRoute } from './router';
import { IntegrityBanner } from './shell/IntegrityBanner';
import { LeftNav } from './shell/LeftNav';
import { OnboardingWizard } from './onboarding/OnboardingWizard';
import { readOnboardingPref } from './settings/prefs';
import { requestOpenSettings, subscribeOnboardingRestart } from './settings/settings-events';
import { AppServicesProvider } from './shell/services-context';
import type { AppServices } from './shell/services-context';
import { documentLocale } from './i18n/current-locale';
import { errorDisplay } from './i18n/error-display';
import { LocaleProvider, useLocale, useT } from './i18n/locale-context';
import { TitleBar } from './shell/TitleBar';
import { useCollapsible } from './shell/useCollapsible';
import { useTheme } from './shell/useTheme';
import { useAppearancePreferences } from './settings/preferences';
import { LiquidBackdrop } from './backdrop/LiquidBackdrop';
import { WorkspaceView, type WorkspaceViewProps } from './WorkspaceView';
import { configureDictation } from './dictation/dictation-runtime';
import { configureSpeech } from './speech/speech-runtime';

export interface AppProps extends Omit<
  WorkspaceViewProps,
  'sidebar' | 'rail' | 'palette' | 'theme' | 'onToggleTheme'
> {
  /** 组合根装配的实例域：资料库、对话偏好与模型路由。必填，漏接在启动即失败（ADR 0049）。 */
  services: AppServices;
  /** 组合根注入的问答服务；未注入时对话视图显示未接入提示。 */
  ask?: AskService;
  /** 组合根注入的知识库只读服务；未注入时知识库视图显示未接入提示。 */
  knowledge?: KnowledgeService;
  /** 组合根注入的任务队列；注入后在顶栏右侧提供最近任务浮层。 */
  jobs?: JobQueue;
  /** 桌面端本地密钥设置服务；未注入（浏览器预览/组件测试）时不显示密钥分区。 */
  settings?: SettingsService;
  /** 组合根注入的设置页诊断服务；未注入时不显示系统状态与重建分区。 */
  diagnostics?: DiagnosticsService;
  /** 桌面端标记：仅在桌面宿主执行启动自检（浏览器预览不触发）。 */
  desktop?: boolean;
  /** 组合根注入的 RAG 维护服务；设置窗口里用于重载/重建索引。 */
  ragAdmin?: RagAdminService;
  /** 组合根注入的项目全景服务；注入后在知识库视图提供全景入口。 */
  panorama?: PanoramaService;
  /** 组合根注入的语音合成服务；注入后朗读与设置试听可用。 */
  speech?: SpeechService;
  /** 组合根注入的语音转写服务；注入后对话输入框与笔记工具栏可录音转写。 */
  stt?: SttService;
  /** 组合根注入的图像生成服务；注入后笔记工具栏与设置页可用。 */
  image?: ImageService;
  /** 桌面端应用更新服务（ADR 0075）；未注入（浏览器预览/组件测试）时不显示检查更新区。 */
  updater?: UpdaterService;
  /** 组合根注入的对话历史端口；未注入时会话只存在内存里（组件测试）。 */
  chatHistory?: ChatHistoryStore;
  /** 顶栏拖拽：Tauri 走原生 startDragging，浏览器预览留空。 */
  onDragStart?: () => Promise<void>;
  /** 外链交给系统默认浏览器打开（桌面端由组合根注入 Rust 安全命令）。 */
  onOpenExternal?: (url: string) => void;
}

const chatClock = { now: () => new Date().toISOString() };
const chatIds = { next: (prefix: string) => `${prefix}-${crypto.randomUUID()}` };

const ROUTE_LABEL_KEYS = {
  workspace: 'shell.leftNav.workspace',
  chat: 'shell.leftNav.chat',
  knowledge: 'shell.leftNav.knowledge',
} as const;

/**
 * 应用壳（P0）：36px 顶栏卡 + 「左导航卡 + 路由视图」+ 共用 28px 状态栏卡。
 * 系统标题栏隐藏后由顶栏卡承担窗口拖动（data-drag-region）；主题切换与最近任务收进顶栏右侧。
 */
export function App(props: AppProps) {
  const { services, ...shellProps } = props;
  return (
    <AppServicesProvider services={services}>
      <LocaleProvider store={services.locale}>
        <AppShell {...shellProps} />
      </LocaleProvider>
    </AppServicesProvider>
  );
}

function AppShell({
  store,
  ask,
  knowledge,
  jobs,
  settings,
  diagnostics,
  desktop,
  ragAdmin,
  panorama,
  speech,
  image,
  updater,
  stt,
  chatHistory,
  onDragStart,
  onOpenExternal,
  ...workspaceProps
}: Omit<AppProps, 'services'>) {
  const t = useT();
  const locale = useLocale();
  const route = useAppRoute();
  const [theme, toggleTheme] = useTheme();
  const appearance = useAppearancePreferences();
  const [notice, setNotice] = useState('');
  const [jobsRefresh, setJobsRefresh] = useState(0);
  const [sessions] = useState(() =>
    createChatSessionStore({
      clock: chatClock,
      ids: chatIds,
      ...(chatHistory ? { history: chatHistory } : {}),
    }),
  );
  useEffect(() => {
    configureSpeech(speech);
    return () => configureSpeech(undefined);
  }, [speech]);
  const [integrityReport, setIntegrityReport] = useState<IntegrityReport | null>(null);
  const [integrityBusy, setIntegrityBusy] = useState(false);
  const [integrityError, setIntegrityError] = useState<{
    code: string;
    message: string;
    detail?: string;
    action: 'db' | 'index' | 'export';
  } | null>(null);
  const [onboarding, setOnboarding] = useState<{ config: AppConfigValues | null } | null>(null);

  function reportIfInconsistent(report: IntegrityReport): IntegrityReport | null {
    const inconsistent =
      report.missingFiles.length > 0 ||
      report.unindexedFiles.length > 0 ||
      report.staleChunks.length > 0;
    return inconsistent ? report : null;
  }

  function rememberIntegrityFailure(error: unknown, action: 'db' | 'index' | 'export'): void {
    const mapped = toTouchstoneError(error);
    const fallbackKey =
      action === 'db'
        ? 'workspace.app.integrity.rebuildDbFailed'
        : action === 'index'
          ? 'workspace.app.integrity.rebuildIndexFailed'
          : 'workspace.app.integrity.exportDiagnosticsFailed';
    const display = errorDisplay(mapped, t, fallbackKey, locale);
    setIntegrityError({
      code: display.code ?? mapped.code,
      message: display.message,
      ...(display.detail !== undefined ? { detail: display.detail } : {}),
      action,
    });
  }
  // 首次配置向导（T4 · E2，ADR 0076）：只在注入设置服务的宿主判断；读取配置失败不弹，避免误扰。
  useEffect(() => {
    let cancelled = false;
    const openRestart = () => {
      if (!settings) {
        setOnboarding({ config: null });
        return;
      }
      void settings
        .loadConfig()
        .then((config) => {
          if (!cancelled) setOnboarding({ config });
        })
        .catch(() => {
          if (!cancelled) setOnboarding({ config: null });
        });
    };
    const unsubscribe = subscribeOnboardingRestart(openRestart);
    if (settings) {
      void settings
        .loadConfig()
        .then((config) => {
          if (cancelled) return;
          if (
            shouldShowOnboarding({
              pref: readOnboardingPref(),
              llmUrl: config.llmUrl,
              llmModel: config.llmModel,
            })
          ) {
            setOnboarding({ config });
          }
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [settings]);
  useEffect(() => {
    if (!desktop || !diagnostics) return;
    let cancelled = false;
    void diagnostics
      .checkIntegrity()
      .then((report) => {
        if (cancelled) return;
        setIntegrityReport(reportIfInconsistent(report));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [desktop, diagnostics]);
  // 启动就绪标记与静默更新检查（ADR 0075）：偏好默认关时 checkOnStartup 不发网络请求；
  // 有更新只提示，不自动下载、不自动重启。
  useEffect(() => {
    if (!updater) return;
    let cancelled = false;
    void updater.markReady().catch(() => undefined);
    void updater
      .checkOnStartup()
      .then((info) => {
        if (cancelled || !info?.available || !info.version) return;
        setNotice(
          translate(documentLocale(), 'workspace.app.updateAvailable', { version: info.version }),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [updater]);
  async function rebuildDatabaseFromBanner(): Promise<void> {
    if (!diagnostics || integrityBusy) return;
    setIntegrityBusy(true);
    setIntegrityError(null);
    try {
      await diagnostics.rebuildDatabase();
      const report = await diagnostics.checkIntegrity();
      setIntegrityReport(reportIfInconsistent(report));
    } catch (error) {
      rememberIntegrityFailure(error, 'db');
    } finally {
      setIntegrityBusy(false);
    }
  }
  async function exportDiagnosticsFromBanner(): Promise<void> {
    if (!diagnostics || integrityBusy) return;
    setIntegrityBusy(true);
    setIntegrityError(null);
    try {
      const path = await diagnostics.exportBundle();
      setNotice(t('workspace.app.diagnosticsExported', { path }));
    } catch (error) {
      rememberIntegrityFailure(error, 'export');
    } finally {
      setIntegrityBusy(false);
    }
  }
  async function rebuildIndexFromBanner(): Promise<void> {
    if (!ragAdmin || integrityBusy) return;
    setIntegrityBusy(true);
    setIntegrityError(null);
    try {
      await ragAdmin.rebuild();
      await ragAdmin.reload();
      if (diagnostics) {
        const report = await diagnostics.checkIntegrity();
        setIntegrityReport(reportIfInconsistent(report));
      }
    } catch (error) {
      rememberIntegrityFailure(error, 'index');
    } finally {
      setIntegrityBusy(false);
    }
  }
  useEffect(() => {
    configureDictation(stt);
    return () => configureDictation(undefined);
  }, [stt]);
  // 退出前收尾（ADR 0048）：对话历史去抖落盘、工作区编辑去抖保存，都靠定时器触发；
  // 关窗或切后台时进程可能直接结束，必须在页面隐藏前补一次，否则最后一段改动会丢。
  useEffect(() => {
    const flushPending = () => {
      void sessions.flush();
      void store.save();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushPending();
    };
    window.addEventListener('pagehide', flushPending);
    // 窗口关闭时 pagehide 在部分 WebView 不触发，beforeunload 是兜底的发起时机。
    window.addEventListener('beforeunload', flushPending);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushPending);
      window.removeEventListener('beforeunload', flushPending);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flushPending();
    };
  }, [sessions, store]);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  // 两翼折叠状态放在壳层：顶栏按钮与工作台共享同一份，避免两处各存一套。
  const sidebar = useCollapsible('touchstone.sidebar.list');
  const rail = useCollapsible('touchstone.sidebar.rail');
  // 命令面板的开关放在壳层：顶栏右上角按钮与工作台内的 ⌘K 共用一份状态。
  const [paletteOpen, setPaletteOpen] = useState(false);
  const palette = {
    open: paletteOpen,
    openPalette: () => setPaletteOpen(true),
    toggle: () => setPaletteOpen((value) => !value),
    close: () => setPaletteOpen(false),
  };

  const statusMessage =
    notice || t(route === 'chat' ? 'workspace.app.statusChat' : 'workspace.app.statusAutosave');

  function openIndexedDocument(doc: string): void {
    const note = findNoteForDocument(snapshot.notes, doc);
    if (!note) {
      setNotice(t('workspace.app.indexedDocMissing', { doc }));
      return;
    }
    void store.open(note.id).then(() => {
      navigate('workspace');
      setNotice('');
    });
  }

  return (
    <>
      <div
        className="app-shell"
        // 启动自检横幅独占 auto 行：避免占用 1fr 行把 app-body 挤进状态栏高度（RB-10 回归）。
        style={
          integrityReport
            ? { gridTemplateRows: 'var(--titlebar-h) auto minmax(0, 1fr) var(--statusbar-h)' }
            : undefined
        }
      >
        <LiquidBackdrop enabled={appearance.material} theme={theme} />
        <TitleBar
          theme={theme}
          onToggleTheme={toggleTheme}
          jobs={jobs}
          jobsRefresh={jobsRefresh}
          onDragStart={onDragStart}
          sidebar={route === 'workspace' || route === 'chat' ? sidebar : undefined}
          rail={route === 'workspace' || route === 'chat' ? rail : undefined}
          onOpenPalette={route === 'workspace' ? palette.openPalette : undefined}
        />
        {integrityReport ? (
          <IntegrityBanner
            report={integrityReport}
            busy={integrityBusy}
            onRebuildDatabase={() => void rebuildDatabaseFromBanner()}
            onRebuildIndex={ragAdmin ? () => void rebuildIndexFromBanner() : undefined}
            onOpenMaintenance={() => requestOpenSettings('diagnostics')}
            onExportDiagnostics={() => void exportDiagnosticsFromBanner()}
            onOpenExternal={onOpenExternal}
            bannerError={
              integrityError
                ? {
                    code: integrityError.code,
                    message: integrityError.message,
                    detail: integrityError.detail,
                    onRetry:
                      integrityError.action === 'db'
                        ? () => void rebuildDatabaseFromBanner()
                        : integrityError.action === 'index'
                          ? () => void rebuildIndexFromBanner()
                          : () => void exportDiagnosticsFromBanner(),
                  }
                : null
            }
          />
        ) : null}
        <div className="app-body">
          <LeftNav
            route={route}
            settings={settings}
            diagnostics={diagnostics}
            knowledge={knowledge}
            ragAdmin={ragAdmin}
            image={image}
            speech={speech}
            stt={stt}
            updater={updater}
            onOpenExternal={onOpenExternal}
            onClearChats={() => {
              sessions.clear();
              setNotice(t('workspace.app.chatsCleared'));
            }}
            knowledgeAvailable={knowledge !== undefined}
          />
          {route === 'chat' && ask ? (
            <ChatView
              ask={ask}
              sessions={sessions}
              settings={settings}
              rail={rail}
              sidebar={sidebar}
              onNotice={setNotice}
              onOpenExternal={onOpenExternal}
              onOpenNote={(id) => {
                void store.open(id).then(() => {
                  navigate('workspace');
                  setNotice('');
                });
              }}
            />
          ) : route === 'chat' ? (
            <section className="route-placeholder" aria-label={t('shell.leftNav.chat')}>
              <p className="empty-hint">{t('workspace.app.chatUnavailable')}</p>
            </section>
          ) : route === 'knowledge' && knowledge ? (
            <KnowledgeView
              knowledge={knowledge}
              panorama={panorama}
              onOpenDocument={openIndexedDocument}
              tagsForDocument={(doc) => tagsForIndexedDocument(snapshot.notes, doc)}
            />
          ) : route === 'knowledge' ? (
            <section className="route-placeholder" aria-label={t('shell.leftNav.knowledge')}>
              <p className="empty-hint">{t('workspace.app.knowledgeUnavailable')}</p>
            </section>
          ) : (
            <WorkspaceView
              {...workspaceProps}
              store={store}
              image={image}
              onOpenExternal={onOpenExternal}
              sidebar={sidebar}
              rail={rail}
              palette={palette}
              theme={theme}
              onToggleTheme={toggleTheme}
              onJobsChanged={() => setJobsRefresh((value) => value + 1)}
            />
          )}
        </div>
        <footer className="app-statusbar" aria-label={t('workspace.app.statusBarAria')}>
          <span
            className={`status-dot${snapshot.dirty ? ' status-dot--dirty' : ''}`}
            aria-hidden="true"
          />
          <span className="statusbar__item">
            {t('workspace.app.noteCount', { count: snapshot.notes.length })}
          </span>
          <span className="statusbar__item">
            {t(snapshot.dirty ? 'workspace.app.unsavedChanges' : 'workspace.app.syncedToDisk')}
          </span>
          <span className="statusbar__item">{statusMessage}</span>
          <span className="statusbar__meta">
            {t('workspace.app.meta', { route: t(ROUTE_LABEL_KEYS[route]) })}
          </span>
        </footer>
      </div>
      {onboarding ? (
        <OnboardingWizard
          initialConfig={onboarding.config}
          settings={settings}
          diagnostics={diagnostics}
          onClose={() => setOnboarding(null)}
        />
      ) : null}
    </>
  );
}
