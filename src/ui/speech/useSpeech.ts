import { useEffect, useSyncExternalStore } from 'react';
import { getSpeechSnapshot, stopSpeechScope, subscribeSpeech } from './speech-runtime';

/** 订阅全局朗读状态（同一时间只允许一个朗读任务）。 */
export function useSpeechSnapshot() {
  return useSyncExternalStore(subscribeSpeech, getSpeechSnapshot, getSpeechSnapshot);
}

/** 组件卸载或离开页面时停止该作用域下的朗读（含合成请求与音频）。 */
export function useSpeechScope(scope: string): void {
  useEffect(() => () => stopSpeechScope(scope), [scope]);
}
