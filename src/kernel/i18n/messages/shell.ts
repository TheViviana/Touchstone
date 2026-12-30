import type { MessageCatalog } from '../types';

/** 壳层：LeftNav / TitleBar / TaskMenu / SettingsButton / ErrorBanner / IntegrityBanner / CrashFallback。 */
export const shellMessages = {
  'shell.separator.guide': [' ｜ ', ' ｜ ', ' ｜ '],
  'shell.separator.colon': ['：', '：', ': '],
  'shell.action.exportDiagnostics': ['导出诊断包', '匯出診斷包', 'Export diagnostics'],

  'shell.errorBanner.details': ['详情', '詳情', 'Details'],
  'shell.errorBanner.retry': ['重试', '重試', 'Retry'],
  'shell.errorBanner.viewHelp': ['查看帮助', '檢視說明', 'View help'],
  'shell.errorBanner.defaultAction': ['处理', '處理', 'Handle'],

  'shell.crash.title': ['应用遇到错误', '應用遇到錯誤', 'Application error'],
  'shell.crash.exporting': ['正在导出诊断包…', '正在匯出診斷包…', 'Exporting diagnostics…'],
  'shell.crash.exported': ['已导出诊断包', '已匯出診斷包', 'Diagnostics exported'],
  'shell.crash.exportFailed': [
    '导出失败：{reason}',
    '匯出失敗：{reason}',
    'Export failed: {reason}',
  ],
  'shell.crash.unknownError': ['未知错误', '未知錯誤', 'Unknown error'],
  'shell.crash.exportBusy': ['正在导出…', '正在匯出…', 'Exporting…'],
  'shell.crash.reload': ['重新加载', '重新載入', 'Reload'],

  'shell.integrity.summary': [
    '启动自检发现不一致：数据库 {notesInDb} 篇 · 磁盘 {filesOnDisk} 篇 · 索引 {chunksInIndex} 篇；未入库 {unindexed} 个 · 文件缺失 {missing} 个 · 过期索引块 {stale} 个',
    '啟動自檢發現不一致：資料庫 {notesInDb} 篇 · 磁碟 {filesOnDisk} 篇 · 索引 {chunksInIndex} 篇；未入庫 {unindexed} 個 · 檔案缺失 {missing} 個 · 過期索引塊 {stale} 個',
    'Startup integrity check found inconsistencies: {notesInDb} notes in the database · {filesOnDisk} notes on disk · {chunksInIndex} notes in the index; unindexed {unindexed} · missing files {missing} · stale index chunks {stale}',
  ],
  'shell.integrity.rebuildDatabase': ['重建数据库', '重建資料庫', 'Rebuild database'],
  'shell.integrity.rebuildIndex': ['重建索引', '重建索引', 'Rebuild index'],
  'shell.integrity.missingHint': [
    '文件缺失，可在 设置→诊断与维护→回收站与上一版本 找回',
    '檔案缺失，可在 設定→診斷與維護→回收站與上一版本 找回',
    'Missing files can be recovered in Settings → Diagnostics & Maintenance → Trash & Previous Versions',
  ],
  'shell.integrity.openMaintenance': [
    '打开诊断与维护',
    '開啟診斷與維護',
    'Open diagnostics & maintenance',
  ],

  'shell.leftNav.mainNav': ['主导航', '主導覽', 'Main navigation'],
  'shell.leftNav.workspace': ['工作台', '工作台', 'Workspace'],
  'shell.leftNav.workspaceHint': [
    '笔记、编辑与导入',
    '筆記、編輯與匯入',
    'Notes, editing, and import',
  ],
  'shell.leftNav.chat': ['对话', '對話', 'Chat'],
  'shell.leftNav.chatHint': [
    '向知识库提问并查看引用',
    '向知識庫提問並查看引用',
    'Ask the knowledge base and view citations',
  ],
  'shell.leftNav.knowledge': ['知识库', '知識庫', 'Knowledge base'],
  'shell.leftNav.knowledgeReady': [
    '知识库索引与原文检索',
    '知識庫索引與原文檢索',
    'Knowledge base index and source search',
  ],
  'shell.leftNav.knowledgeUnavailable': [
    '知识库服务未接入',
    '知識庫服務未接入',
    'Knowledge base service is not connected',
  ],

  'shell.settingsButton.label': ['设置', '設定', 'Settings'],
  'shell.taskMenu.recentTasks': ['最近任务', '最近任務', 'Recent tasks'],

  'shell.titleBar.expandKnowledge': ['展开知识库', '展開知識庫', 'Expand knowledge base'],
  'shell.titleBar.collapseKnowledge': ['收起知识库', '收起知識庫', 'Collapse knowledge base'],
  'shell.titleBar.expandReview': ['展开阅读与审核', '展開閱讀與審核', 'Expand reading & review'],
  'shell.titleBar.collapseReview': [
    '收起阅读与审核',
    '收起閱讀與審核',
    'Collapse reading & review',
  ],
  'shell.titleBar.toggleTheme': ['切换主题', '切換主題', 'Toggle theme'],
  'shell.titleBar.toDark': ['切换到深色', '切換到深色', 'Switch to dark'],
  'shell.titleBar.toLight': ['切换到浅色', '切換到淺色', 'Switch to light'],
  'shell.titleBar.commandPalette': ['命令面板', '命令面板', 'Command palette'],
  'shell.titleBar.commandPaletteHint': ['命令面板（⌘K）', '命令面板（⌘K）', 'Command palette (⌘K)'],

  'shell.services.missingProvider': [
    '缺少 AppServicesProvider：应用服务必须由组合根注入（ADR 0049）',
    '缺少 AppServicesProvider：應用服務必須由組合根注入（ADR 0049）',
    'Missing AppServicesProvider: app services must be injected by the composition root (ADR 0049)',
  ],
} as const satisfies MessageCatalog;
