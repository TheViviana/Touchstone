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
  const [baseline, setBaseline] = useState<AppConfigValues | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [errorDetail, setErrorDetail] = useState('');
  const [message, setMessage] = useState('');
  const [feedbackOwner, setFeedbackOwner] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!settings) return;
    setLoading(true);
    setFeedbackOwner(null);
    setError('');
    setErrorCode('');
    setErrorDetail('');
    try {
      const loaded = await settings.loadConfig();
      setValues(loaded);
      setBaseline(loaded);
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

  const update = useCallback((patch: Partial<AppConfigValues>, owner?: string) => {
    if (owner !== undefined) setFeedbackOwner(owner);
    setValues((current) => (current ? { ...current, ...patch } : current));
    setMessage('');
  }, []);

  const save = useCallback(
    async (owner?: string): Promise<AppConfigValues | null> => {
      if (!settings || !values || saving) return null;
      if (owner !== undefined) setFeedbackOwner(owner);
      setSaving(true);
      setError('');
      setErrorCode('');
      setErrorDetail('');
      setMessage('');
      try {
        const saved = await settings.saveConfig(values);
        setValues(saved);
        setBaseline(saved);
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
    },
    [settings, values, saving, t, locale],
  );

  const dirty =
    values !== null && baseline !== null && JSON.stringify(values) !== JSON.stringify(baseline);
  const discard = useCallback(() => {
    if (!baseline || saving) return;
    setValues(baseline);
    setError('');
    setErrorCode('');
    setErrorDetail('');
    setMessage('');
    setFeedbackOwner(null);
  }, [baseline, saving]);

  return {
    values,
    dirty,
    loading,
    saving,
    error,
    errorCode,
    errorDetail,
    message,
    feedbackOwner,
    reload,
    update,
    save,
    discard,
  };
}

export type ConfigFormState = ReturnType<typeof useConfigForm>;

/**
 * 同一分区会同时展示多节配置表单，它们共用一份 config.toml 草稿；
 * 保存提示与保存错误只属于触发操作的那一节，加载错误只由该分区第一节展示。
 */
export function scopeConfigForm(
  config: ConfigFormState,
  owner: string,
  primary: boolean,
): ConfigFormState {
  const showError = config.feedbackOwner === owner || (config.feedbackOwner === null && primary);
  return {
    ...config,
    update: (patch) => config.update(patch, owner),
    save: () => config.save(owner),
    message: config.feedbackOwner === owner ? config.message : '',
    error: showError ? config.error : '',
    errorCode: showError ? config.errorCode : '',
    errorDetail: showError ? config.errorDetail : '',
  };
}
