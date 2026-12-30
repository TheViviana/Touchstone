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
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../i18n/locale-context';
import { readPref, writePref } from '../settings/prefs';
import { SettingsDialog } from '../settings/SettingsDialog';
import { subscribeOpenSettings, type SettingsPage } from '../settings/settings-events';
import { Icon } from './Icon';

const PAGE_KEY = 'touchstone.settings.page';
const VALID_PAGES: readonly SettingsPage[] = [
  'general',
  'appearance',
  'editor',
  'models',
  'image',
  'speech',
  'routing',
  'rag',
  'import',
  'prompts',
  'skills',
  'diagnostics',
];

function readLastPage(): SettingsPage {
  // 隐私模式下读不到上次分组时从外观开始。
  const stored = readPref(PAGE_KEY);
  if (stored && (VALID_PAGES as readonly string[]).includes(stored)) {
    return stored as SettingsPage;
  }
  return 'appearance';
}

export interface SettingsButtonProps {
  /** 桌面宿主注入的本地凭据与配置服务；未注入（浏览器预览/组件测试）时界面偏好仍可用。 */
  settings?: SettingsService;
  /** 组合根注入的诊断服务；注入后在设置窗口显示系统状态与诊断分区。 */
  diagnostics?: DiagnosticsService;
  /** 知识库服务：RAG 设置里检测连接与索引状态。 */
  knowledge?: KnowledgeService;
  /** RAG 维护服务：设置里重载/重建索引。 */
  ragAdmin?: RagAdminService;
  image?: ImageService;
  speech?: SpeechService;
  stt?: SttService;
  /** 应用更新服务（ADR 0075）；未注入时不显示检查更新区。 */
  updater?: UpdaterService;
  /** 外链打开（错误帮助等）；未注入时不渲染「查看帮助」按钮。 */
  onOpenExternal?: (url: string) => void;
  /** 清空全部对话历史（通用设置里的维护入口）。 */
  onClearChats?: () => void;
}

/**
 * 左下角设置入口：打开居中模态设置窗口（对齐 Ember2 原型的分组设置形态）。
 * 界面偏好即时生效并落本地存储；服务配置与凭据由设置窗口统一处理。
 */
export function SettingsButton({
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
}: SettingsButtonProps = {}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<SettingsPage>(readLastPage);

  const changePage = useCallback((next: SettingsPage) => {
    setPage(next);
    // 无法持久化时仅本次生效。
    writePref(PAGE_KEY, next);
  }, []);

  useEffect(
    () =>
      subscribeOpenSettings((next) => {
        changePage(next);
        setOpen(true);
      }),
    [changePage],
  );

  const close = useCallback(() => setOpen(false), []);

  return (
    <div className="nav-settings">
      <button
        type="button"
        className="left-nav__item"
        aria-label={t('shell.settingsButton.label')}
        data-testid="open-settings"
        aria-expanded={open}
        aria-haspopup="dialog"
        title={t('shell.settingsButton.label')}
        onClick={() => {
          if (!open) setPage(readLastPage());
          setOpen((value) => !value);
        }}
      >
        <Icon name="sliders" size={18} />
      </button>
      {open
        ? createPortal(
            <SettingsDialog
              page={page}
              onPageChange={changePage}
              onClose={close}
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
            />,
            document.body,
          )
        : null}
    </div>
  );
}
