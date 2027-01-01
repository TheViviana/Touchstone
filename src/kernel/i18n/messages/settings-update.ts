import type { MessageCatalog } from '../types';

/** 应用更新、下载与回滚相关消息。 */
export const settingsUpdateMessages = {
  'settings.diagnostics.update.title': ['应用更新', '應用程式更新', 'App updates'],
  'settings.diagnostics.update.desc': [
    '手动检查 GitHub Releases 上的新版本，经 minisign 签名校验后下载安装；不会静默下载或自动重启。 当前版本：',
    '手動檢查 GitHub Releases 上的新版本，經 minisign 簽章校驗後下載安裝；不會靜默下載或自動重新啟動。 目前版本：',
    'Manually check for new versions on GitHub Releases and download/install after minisign signature verification; nothing is downloaded silently and the app never restarts automatically. Current version:',
  ],
  'settings.diagnostics.update.rolledBackPrefix': [
    '已回滚到上一版本 ',
    '已回滾到上一版本 ',
    'Rolled back to previous version ',
  ],
  'settings.diagnostics.update.rolledBackSuffix': ['。', '。', '.'],
  'settings.diagnostics.update.rollbackFailure': [
    '自动回滚未完成：{reason}；可先手动重启应用或检查应用目录写权限。',
    '自動回滾未完成：{reason}；可先手動重新啟動應用程式或檢查應用程式目錄寫入權限。',
    'Automatic rollback did not complete: {reason}. You can restart the app manually first or check write permissions on the app directory.',
  ],
  'settings.diagnostics.update.checking': ['检查中…', '檢查中…', 'Checking…'],
  'settings.diagnostics.update.check': ['检查更新', '檢查更新', 'Check for updates'],
  'settings.diagnostics.update.latest': [
    '当前已是最新版本。',
    '目前已是最新版本。',
    'You are on the latest version.',
  ],
  'settings.diagnostics.update.downloading': [
    '下载中 {progress}',
    '下載中 {progress}',
    'Downloading {progress}',
  ],
  'settings.diagnostics.update.bytes': ['{bytes} 字节', '{bytes} 位元組', '{bytes} bytes'],
  'settings.diagnostics.update.readyHint': [
    '更新已下载，点击「重启并更新」后生效。',
    '更新已下載，點擊「重新啟動並更新」後生效。',
    'Update downloaded. Click "Restart and update" to apply.',
  ],
  'settings.diagnostics.update.foundVersion': [
    '发现新版本 ',
    '發現新版本 ',
    'New version available ',
  ],
  'settings.diagnostics.update.publishedAt': ['（{date}）', '（{date}）', ' ({date})'],
  'settings.diagnostics.update.download': ['下载更新', '下載更新', 'Download update'],
  'settings.diagnostics.update.restartAndUpdate': [
    '重启并更新',
    '重新啟動並更新',
    'Restart and update',
  ],
  'settings.diagnostics.update.retry': ['重试检查', '重試檢查', 'Retry check'],
  'settings.diagnostics.update.startupTitle': [
    '启动时检查更新',
    '啟動時檢查更新',
    'Check for updates on startup',
  ],
  'settings.diagnostics.update.startupDesc': [
    '默认关闭；开启后仅静默检查并提示，不自动下载、不自动重启。',
    '預設關閉；開啟後僅靜默檢查並提示，不會自動下載、不會自動重新啟動。',
    'Off by default; when enabled, it only checks silently and notifies—no automatic download or restart.',
  ],
  'settings.diagnostics.update.prefOn': [
    '已开启，下次启动时静默检查（仅提示，不自动下载）',
    '已開啟，下次啟動時靜默檢查（僅提示，不會自動下載）',
    'Enabled. It will check silently on next startup (notify only, no automatic download).',
  ],
  'settings.diagnostics.update.prefOff': [
    '已关闭启动时检查',
    '已關閉啟動時檢查',
    'Startup check disabled',
  ],
  'settings.diagnostics.update.rollingBack': ['回滚中…', '回滾中…', 'Rolling back…'],
  'settings.diagnostics.update.confirmRollback': [
    '确认回滚到 {version}',
    '確認回滾到 {version}',
    'Confirm rollback to {version}',
  ],
  'settings.diagnostics.update.rollbackToWithVersion': [
    '回滚到上一版本（{version}）',
    '回滾到上一版本（{version}）',
    'Roll back to previous version ({version})',
  ],
  'settings.diagnostics.update.rollbackTo': [
    '回滚到上一版本',
    '回滾到上一版本',
    'Roll back to previous version',
  ],
  'settings.diagnostics.update.previousVersion': ['上一版本', '上一版本', 'previous version'],
  'settings.diagnostics.update.rollbackHintAvailable': [
    '回滚会保留当前工作区与数据，但旧版本遇到新数据库时仍会明确拒绝写入。',
    '回滾會保留目前工作區與資料，但舊版本遇到新資料庫時仍會明確拒絕寫入。',
    'Rollback keeps the current workspace and data, but an older version will still refuse to write to a newer database.',
  ],
  'settings.diagnostics.update.rollbackHintUnavailable': [
    '暂无可回滚的上一版本应用包。',
    '暫無可回滾的上一版本應用程式套件。',
    'No previous app version is available to roll back to.',
  ],
  'settings.diagnostics.update.rollbackFailed': ['回滚失败', '回滾失敗', 'Rollback failed'],
  'settings.diagnostics.update.rollbackDone': [
    '已回滚到 {version}，正在重启…',
    '已回滾到 {version}，正在重新啟動…',
    'Rolled back to {version}, restarting…',
  ],
  'settings.diagnostics.update.checkFailed': ['更新失败', '更新失敗', 'Update check failed'],
  'settings.diagnostics.update.downloadFailed': ['更新失败', '更新失敗', 'Update download failed'],
  'settings.diagnostics.update.relaunchFailed': ['更新失败', '更新失敗', 'Update restart failed'],
} as const satisfies MessageCatalog;
