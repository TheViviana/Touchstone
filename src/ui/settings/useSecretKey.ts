import { DEFAULT_LOCALE, translate } from '@kernel';
import type { MessageKey } from '@kernel';
import type { SettingsService } from '@services';
import { useCallback, useEffect, useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';

export type KeyStatus = 'checking' | 'configured' | 'missing' | 'error';

export function keyStatusLabel(
  status: KeyStatus,
  t: (key: MessageKey) => string = (key) => translate(DEFAULT_LOCALE, key),
): string {
  switch (status) {
    case 'configured':
      return t('common.keyStatus.configured');
    case 'missing':
      return t('common.keyStatus.missing');
    case 'error':
      return t('common.keyStatus.error');
    default:
      return t('common.keyStatus.checking');
  }
}

/** 本地凭据字段的状态与保存/清除；界面只拿状态，不读取明文 Key。 */
export type SecretKeyKind = 'llm' | 'mineru' | 'image' | 'tts' | 'stt';

function secretKeyLabel(kind: SecretKeyKind, t: (key: MessageKey) => string): string {
  return t(`common.secretKey.${kind}` as MessageKey);
}

export function useSecretKey(settings: SettingsService | undefined, kind: SecretKeyKind) {
  const t = useT();
  const locale = useLocale();
  const [status, setStatus] = useState<KeyStatus>('checking');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [detail, setDetail] = useState('');
  const label = secretKeyLabel(kind, t);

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
    setDetail('');
    void refresh();
  }, [refresh]);

  const save = useCallback(async () => {
    if (!settings || busy) return;
    setBusy(true);
    setMessage('');
    setDetail('');
    try {
      if (kind === 'llm') await settings.saveLlmKey(draft);
      else if (kind === 'mineru') await settings.saveMineruKey(draft);
      else if (kind === 'image') await settings.saveImageKey(draft);
      else if (kind === 'tts') await settings.saveTtsKey(draft);
      else await settings.saveSttKey(draft);
      setDraft('');
      setStatus('configured');
      setMessage(t('common.secretKey.saved'));
    } catch (error) {
      const display = errorDisplay(
        error,
        (key) => t(key, { label }),
        'common.secretKey.saveFailed',
        locale,
      );
      setMessage(display.message);
      setDetail(display.detail ?? '');
    } finally {
      setBusy(false);
    }
  }, [settings, busy, kind, draft, label, t, locale]);

  const clear = useCallback(async () => {
    if (!settings || busy) return;
    setBusy(true);
    setMessage('');
    setDetail('');
    try {
      if (kind === 'llm') await settings.clearLlmKey();
      else if (kind === 'mineru') await settings.clearMineruKey();
      else if (kind === 'image') await settings.clearImageKey();
      else if (kind === 'tts') await settings.clearTtsKey();
      else await settings.clearSttKey();
      setStatus('missing');
      setMessage(t('common.secretKey.cleared'));
    } catch (error) {
      const display = errorDisplay(
        error,
        (key) => t(key, { label }),
        'common.secretKey.clearFailed',
        locale,
      );
      setMessage(display.message);
      setDetail(display.detail ?? '');
    } finally {
      setBusy(false);
    }
  }, [settings, busy, kind, label, t, locale]);

  return { status, draft, setDraft, busy, message, detail, label, save, clear, refresh };
}
