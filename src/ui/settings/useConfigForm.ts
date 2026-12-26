import { toTouchstoneError } from '@kernel';
import type { AppConfigValues, SettingsService } from '@services';
import { useCallback, useEffect, useState } from 'react';

/** 设置窗口共享的一份 config.toml 表单状态；保存成功后才更新基线。 */
export function useConfigForm(settings?: SettingsService) {
  const [values, setValues] = useState<AppConfigValues | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [message, setMessage] = useState('');

  const reload = useCallback(async () => {
    if (!settings) return;
    setLoading(true);
    setError('');
    setErrorCode('');
    try {
      setValues(await settings.loadConfig());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '读取配置失败');
      setErrorCode(toTouchstoneError(loadError).code);
    } finally {
      setLoading(false);
    }
  }, [settings]);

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
    setMessage('');
    try {
      const saved = await settings.saveConfig(values);
      setValues(saved);
      setMessage(
        '配置已保存到 config.toml；模型服务地址、默认模型与模型路由即时生效，解析引擎等其余项重启后生效',
      );
      return saved;
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : '保存配置失败');
      setErrorCode(toTouchstoneError(saveError).code);
      return null;
    } finally {
      setSaving(false);
    }
  }, [settings, values, saving]);

  return { values, loading, saving, error, errorCode, message, reload, update, save };
}

export type ConfigFormState = ReturnType<typeof useConfigForm>;
