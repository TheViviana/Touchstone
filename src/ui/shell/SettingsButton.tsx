import type {
  DiagnosticsService,
  ImageService,
  KnowledgeService,
  RagAdminService,
  SettingsService,
  SpeechService,
  SttService,
} from '@services';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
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
  try {
    const stored = window.localStorage.getItem(PAGE_KEY);
    if (stored && (VALID_PAGES as readonly string[]).includes(stored)) {
      return stored as SettingsPage;
    }
  } catch {
    // 隐私模式下读不到上次分组时从外观开始。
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
  onClearChats,
}: SettingsButtonProps = {}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<SettingsPage>(readLastPage);

  const changePage = useCallback((next: SettingsPage) => {
    setPage(next);
    try {
      window.localStorage.setItem(PAGE_KEY, next);
    } catch {
      // 无法持久化时仅本次生效。
    }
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
        aria-label="设置"
        aria-expanded={open}
        aria-haspopup="dialog"
        title="设置"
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
              onClearChats={onClearChats}
            />,
            document.body,
          )
        : null}
    </div>
  );
}
