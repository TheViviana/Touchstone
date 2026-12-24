import type { SettingsService } from '@services';
import { useCallback, useEffect, useState } from 'react';

export type KeyStatus = 'checking' | 'configured' | 'missing' | 'error';

export function keyStatusLabel(status: KeyStatus): string {
  switch (status) {
    case 'configured':
      return '已配置';
    case 'missing':
      return '未配置';
    case 'error':
      return '读取失败';
    default:
      return '检查中';
  }
}

/** 本地凭据字段的状态与保存/清除；界面只拿状态，不读取明文 Key。 */
const KEY_LABELS: Record<'llm' | 'mineru' | 'image' | 'tts' | 'stt', string> = {
  llm: 'oMLX API Key',
  mineru: 'MinerU API Key',
  image: '图像生成 API Key',
  tts: '语音合成 API Key',
  stt: '语音转写 API Key',
};

export type SecretKeyKind = keyof typeof KEY_LABELS;

export function useSecretKey(settings: SettingsService | undefined, kind: SecretKeyKind) {
  const [status, setStatus] = useState<KeyStatus>('checking');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const label = KEY_LABELS[kind];

  const refresh = useCallback(async () => {
    if (!settings) return;
    try {
      const next =
        kind === 'llm'
          ? await settings.llmKeyStatus()
          : kind === 'mineru'
            ? await settings.mineruKeyStatus()
            : kind === 'image'
              ? await settings.imageKeyStatus()
              : kind === 'tts'
                ? await settings.ttsKeyStatus()
                : await settings.sttKeyStatus();
      setStatus(next === 'configured' ? 'configured' : 'missing');
    } catch {
      setStatus('error');
    }
  }, [settings, kind]);

  useEffect(() => {
    setMessage('');
    void refresh();
  }, [refresh]);

  const save = useCallback(async () => {
    if (!settings || busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (kind === 'llm') await settings.saveLlmKey(draft);
      else if (kind === 'mineru') await settings.saveMineruKey(draft);
      else if (kind === 'image') await settings.saveImageKey(draft);
      else if (kind === 'tts') await settings.saveTtsKey(draft);
      else await settings.saveSttKey(draft);
      setDraft('');
      setStatus('configured');
      setMessage('API Key 已保存到本地凭据文件');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : `保存 ${label} 失败`);
    } finally {
      setBusy(false);
    }
  }, [settings, busy, kind, draft, label]);

  const clear = useCallback(async () => {
    if (!settings || busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (kind === 'llm') await settings.clearLlmKey();
      else if (kind === 'mineru') await settings.clearMineruKey();
      else if (kind === 'image') await settings.clearImageKey();
      else if (kind === 'tts') await settings.clearTtsKey();
      else await settings.clearSttKey();
      setStatus('missing');
      setMessage('已清除本地保存的 API Key');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : `清除 ${label} 失败`);
    } finally {
      setBusy(false);
    }
  }, [settings, busy, kind, label]);

  return { status, draft, setDraft, busy, message, save, clear, refresh };
}
