import { toTouchstoneError } from '@kernel';
import type { AppConfigValues, SettingsService } from '@services';
import { useCallback, useEffect, useState } from 'react';
import { errorDisplay } from '../i18n/error-display';
import { useLocale, useT } from '../i18n/locale-context';

/** 设置窗口共享的一份 config.toml 表单状态；保存成功后才更新基线。 */
export function useConfigForm(settings?: SettingsService) {
  const t = useT();
  const locale = useLocale();
  const [values, setValues] = useState<AppConfigValues | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [errorDetail, setErrorDetail] = useState('');
  const [message, setMessage] = useState('');

  const reload = useCallback(async () => {
    if (!settings) return;
    setLoading(true);
    setError('');
    setErrorCode('');
    setErrorDetail('');
    try {
      setValues(await settings.loadConfig());
    } catch (loadError) {
      const display = errorDisplay(loadError, t, 'common.configForm.loadFailed', locale);
      setError(display.message);
      setErrorCode(display.code ?? toTouchstoneError(loadError).code);
      setErrorDetail(display.detail ?? '');
    } finally {
      setLoading(false);
    }
  }, [settings, t, locale]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const update = useCallback((patch: Partial<AppConfigValues>) => {
    setValues((current) => (current ? { ...current, ...patch } : current));
    setMessage('');
  }, []);

  const save = useCallback(async (): Promise<AppConfigValues | null> => {
    if (!settings || !values || saving) return null;
    setSaving(true);
    setError('');
    setErrorCode('');
    setErrorDetail('');
    setMessage('');
    try {
      const saved = await settings.saveConfig(values);
      setValues(saved);
      setMessage(t('common.configForm.saved'));
      return saved;
    } catch (saveError) {
      const display = errorDisplay(saveError, t, 'common.configForm.saveFailed', locale);
      setError(display.message);
      setErrorCode(display.code ?? toTouchstoneError(saveError).code);
      setErrorDetail(display.detail ?? '');
      return null;
    } finally {
      setSaving(false);
    }
  }, [settings, values, saving, t, locale]);

  return {
    values,
    loading,
    saving,
    error,
    errorCode,
    errorDetail,
    message,
    reload,
    update,
    save,
  };
}

export type ConfigFormState = ReturnType<typeof useConfigForm>;
