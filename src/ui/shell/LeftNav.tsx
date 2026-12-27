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
import type { AppRoute } from '../router';
import { navigate } from '../router';
import { Icon, type IconName } from './Icon';
import { SettingsButton } from './SettingsButton';

export interface LeftNavProps {
  route: AppRoute;
  /** 桌面宿主注入的本地密钥设置服务；浏览器预览不传。 */
  settings?: SettingsService;
  /** 设置窗口里的系统状态与数据库重建服务；未注入时只保留原有设置分区。 */
  diagnostics?: DiagnosticsService;
  /** 知识库与 RAG 维护服务：设置窗口里的连接检测与索引操作。 */
  knowledge?: KnowledgeService;
  ragAdmin?: RagAdminService;
  image?: ImageService;
  speech?: SpeechService;
  stt?: SttService;
  /** 应用更新服务（ADR 0075）；浏览器预览不注入。 */
  updater?: UpdaterService;
  /** 外链打开（错误帮助等）；未注入时不渲染「查看帮助」按钮。 */
  onOpenExternal?: (url: string) => void;
  /** 设置里「清空对话历史」：由应用壳注入会话清理。 */
  onClearChats?: () => void;
  /** 问答 RAG 桥已接入时开放知识库只读视图；未接入保持禁用。 */
  knowledgeAvailable?: boolean;
}

const ITEMS: Array<{ route: AppRoute; label: string; icon: IconName; hint: string }> = [
  { route: 'workspace', label: '工作台', icon: 'home', hint: '笔记、编辑与导入' },
  { route: 'chat', label: '对话', icon: 'message', hint: '向知识库提问并查看引用' },
];

/** 52px 导航卡：品牌块 + 线性 SVG 导航项，图标下不放文字。 */
export function LeftNav({
  route,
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
  knowledgeAvailable = false,
}: LeftNavProps) {
  return (
    <nav className="left-nav" aria-label="主导航">
      <span className="left-nav__brand" aria-hidden="true">
        <Icon name="logo" size={18} />
      </span>
      {ITEMS.map((item) => (
        <button
          key={item.route}
          type="button"
          className={`left-nav__item${route === item.route ? ' left-nav__item--active' : ''}`}
          data-testid={`nav-${item.route}`}
          aria-label={item.label}
          aria-current={route === item.route ? 'page' : undefined}
          title={item.hint}
          onClick={() => navigate(item.route)}
        >
          <Icon name={item.icon} size={18} />
        </button>
      ))}
      <button
        type="button"
        className={`left-nav__item${route === 'knowledge' ? ' left-nav__item--active' : ''}${
          knowledgeAvailable ? '' : ' left-nav__item--disabled'
        }`}
        data-testid="nav-knowledge"
        aria-label="知识库"
        aria-current={route === 'knowledge' ? 'page' : undefined}
        title={knowledgeAvailable ? '知识库索引与原文检索' : '知识库服务未接入'}
        disabled={!knowledgeAvailable}
        onClick={() => navigate('knowledge')}
      >
        <Icon name="database" size={18} />
      </button>
      <span className="left-nav__spacer" />
      <SettingsButton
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
      />
    </nav>
  );
}
