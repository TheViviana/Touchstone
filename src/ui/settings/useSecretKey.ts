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
export function useSecretKey(settings: SettingsService | undefined, kind: 'llm' | 'mineru') {
  const [status, setStatus] = useState<KeyStatus>('checking');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const label = kind === 'llm' ? 'oMLX API Key' : 'MinerU API Key';

  const refresh = useCallback(async () => {
    if (!settings) return;
    try {
      const next =
        kind === 'llm' ? await settings.llmKeyStatus() : await settings.mineruKeyStatus();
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
      else await settings.saveMineruKey(draft);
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
      else await settings.clearMineruKey();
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
