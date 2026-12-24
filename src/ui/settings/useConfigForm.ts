import type { AppConfigValues, SettingsService } from '@services';
import { useCallback, useEffect, useState } from 'react';

/** 设置窗口共享的一份 config.toml 表单状态；保存成功后才更新基线。 */
export function useConfigForm(settings?: SettingsService) {
  const [values, setValues] = useState<AppConfigValues | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const reload = useCallback(async () => {
    if (!settings) return;
    setLoading(true);
    setError('');
    try {
      setValues(await settings.loadConfig());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : '读取配置失败');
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

  const save = useCallback(async () => {
    if (!settings || !values || saving) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      setValues(await settings.saveConfig(values));
      setMessage('配置已保存到 config.toml；服务地址与解析引擎变更需重启应用后生效');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : '保存配置失败');
    } finally {
      setSaving(false);
    }
  }, [settings, values, saving]);

  return { values, loading, saving, error, message, reload, update, save };
}

export type ConfigFormState = ReturnType<typeof useConfigForm>;
