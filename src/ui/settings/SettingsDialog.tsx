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

const PAGES: readonly PageDef[] = [
  {
    id: 'general',
    label: '通用与个性化',
    group: '工作台',
    hint: '名字、问候语与对话历史',
    keywords: '通用 个人资料 名字 您的名字 问候语 对话历史 清空 anythingllm',
  },
  {
    id: 'appearance',
    label: '外观与窗口',
    group: '工作台',
    hint: '主题、主色与辅助色',
    keywords: '主题 颜色 主色 辅助色 材质 浅色 深色',
  },
  {
    id: 'editor',
    label: '笔记与编辑',
    group: '工作台',
    hint: '默认视图、字号与行号',
    keywords: '笔记 编辑 阅读 分栏 字号 行高 行号 栏宽',
  },
  {
    id: 'models',
    label: '模型与翻译',
    group: '连接与模型',
    hint: '提供商、模型与翻译',
    keywords: '模型 omlx api key 翻译 目标语言 服务',
  },
  {
    id: 'image',
    label: '图像生成',
    group: '连接与模型',
    hint: '服务地址、模型发现与默认参数',
    keywords: '图像 图片 生成 配图 image dall-e flux 模型 尺寸 比例',
  },
  {
    id: 'speech',
    label: '语音',
    group: '连接与模型',
    hint: '朗读合成服务、音色与试听',
    keywords: '语音 朗读 tts speech 音色 语速 试听 合成 转写 录音 麦克风 stt 语音输入',
  },
  {
    id: 'routing',
    label: '模型路由',
    group: '连接与模型',
    hint: '对话、写作、翻译分别选模型',
    keywords: '路由 模型 对话 写作 翻译 route 生效',
  },
  {
    id: 'rag',
    label: '知识库与 RAG',
    group: '连接与模型',
    hint: '连接、召回与索引维护',
    keywords: '知识库 rag rag2 桥 检索 召回 索引 重载 重建 anythingllm',
  },
  {
    id: 'import',
    label: '导入与解析',
    group: '连接与模型',
    hint: 'PDF 引擎与 MinerU',
    keywords: '导入 解析 pdf mineru 官方 api 档位 ocr 大文件',
  },
  {
    id: 'prompts',
    label: '提示词与回忆',
    group: '助手资料',
    hint: '两套界面的长期提示词与回忆',
    keywords: '提示词 长期提示词 内置提示词 回忆 导入 md 编辑 问答 资料库',
  },
  {
    id: 'skills',
    label: '技能库',
    group: '助手资料',
    hint: '导入、添加与全局启用技能',
    keywords: 'skill 技能 导入 添加 全局 通用 选择',
  },
  {
    id: 'diagnostics',
    label: '诊断与维护',
    group: '系统',
    hint: '服务健康、索引与数据库',
    keywords: '诊断 健康 状态 服务 索引 重建 数据库 模块 日志 工作区',
  },
];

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
  const [query, setQuery] = useState('');
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const configForm = useConfigForm(settings);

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
        ? PAGES.filter((item) =>
            `${item.label} ${item.hint} ${item.keywords}`.toLowerCase().includes(normalized),
          )
        : PAGES,
    [normalized],
  );
  const active = PAGES.find((item) => item.id === page) ?? (PAGES[0] as PageDef);
  const groups = [...new Set(visiblePages.map((item) => item.group))];

  return (
    <div className="settings-overlay" data-testid="settings-overlay">
      <div
        className="settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label="设置"
        ref={dialogRef}
        data-testid="settings-dialog"
      >
        <aside className="settings-nav" aria-label="设置分组">
          <div className="settings-nav__head">
            <p className="settings-nav__title">设置</p>
          </div>
          <div className="settings-nav__search">
            <Icon name="search" size={14} />
            <input
              className="input"
              aria-label="搜索设置"
              placeholder="搜索设置"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="settings-nav__list">
            {groups.length === 0 ? (
              <p className="settings-hint">没有匹配的设置项</p>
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
                <p className="settings-hint">当前环境未注入诊断服务。</p>
              )
            ) : null}
          </div>
          <footer className="settings-main__foot">
            <span>
              界面偏好即时生效；模型服务地址、默认模型与模型路由保存后即时生效，解析引擎等其余项重启后生效。
            </span>
          </footer>
        </section>
      </div>
    </div>
  );
}
