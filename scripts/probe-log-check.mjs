/**
 * 探针日志级别判定：tauri-plugin-log 实际格式为
 * `[2026-12-26][14:06:16][touchstone_lib::state][ERROR] 消息`，级别是 [ERROR] 段，
 * 不再用空格包围的 ` ERROR ` 作为唯一判据；同时兼容不带级别标签的旧 ` ERROR ` 写法。
 * 带 [INFO]/[WARN]/[DEBUG]/[TRACE] 标签的行即使正文出现 ERROR 字样也不误报。
 */
export function hasErrorLevelLine(line) {
  if (typeof line !== 'string') return false;
  if (line.includes('[ERROR]')) return true;
  if (/\[(?:INFO|WARN|DEBUG|TRACE)\]/.test(line)) return false;
  return line.includes(' ERROR ');
}
