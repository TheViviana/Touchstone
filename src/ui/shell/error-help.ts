import { errorHelpUrl, isErrorCode } from '@kernel';

/** 生成错误横幅「查看帮助」回调：外链打开器未注入或错误码未知时返回 undefined（不渲染死按钮）。 */
export function errorHelpHandler(
  code: string,
  onOpenExternal?: (url: string) => void,
): (() => void) | undefined {
  if (!onOpenExternal || !isErrorCode(code)) return undefined;
  const url = errorHelpUrl(code);
  return () => onOpenExternal(url);
}
