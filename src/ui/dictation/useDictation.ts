import { useEffect, useSyncExternalStore } from 'react';
import {
  cancelDictationScope,
  getDictationSnapshot,
  subscribeDictation,
} from './dictation-runtime';

/** 订阅全局语音输入状态（同一时间只允许一个录音任务）。 */
export function useDictationSnapshot() {
  return useSyncExternalStore(subscribeDictation, getDictationSnapshot, getDictationSnapshot);
}

/** 组件卸载时停止该作用域下的录音/转写，避免麦克风与请求泄漏。 */
export function useDictationScope(scope: string): void {
  useEffect(() => () => cancelDictationScope(scope), [scope]);
}
