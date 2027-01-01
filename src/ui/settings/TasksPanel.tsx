import type { SettingsService } from '@services';
import { RoutingPanel } from './RoutingPanel';
import { TranslationCard } from './TranslationCard';
import type { ConfigFormState } from './useConfigForm';

export interface TasksPanelProps {
  settings?: SettingsService;
  config: ConfigFormState;
  /** 同一分区已有前面的配置小节展示不可用提示时隐藏重复提示。 */
  hideUnavailable?: boolean;
}

/** 任务模型与翻译：对话/写作/翻译路由 + 翻译方式与目标语言；保存由分区共享保存栏负责。 */
export function TasksPanel({ settings, config, hideUnavailable = false }: TasksPanelProps) {
  return (
    <div className="settings-panel" data-testid="settings-panel-tasks">
      <RoutingPanel settings={settings} config={config} hideUnavailable={hideUnavailable} />
      <TranslationCard settings={settings} />
    </div>
  );
}
