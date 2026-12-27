/**
 * 首次配置向导的纯判定（T4 · E2，ADR 0076）：
 * 偏好未完成且配置里没有可用模型（接口地址或模型为空）时才弹；已有可用模型配置的老用户永不弹。
 */
export const ONBOARDING_PREF_KEY = 'touchstone.onboarding';

export type OnboardingPref = 'done' | 'skipped';

export interface OnboardingDecisionInput {
  /** 偏好原始值；未设置传 null，损坏值按未完成处理。 */
  pref?: string | null;
  llmUrl?: string;
  llmModel?: string;
}

export function parseOnboardingPref(raw: string | null | undefined): OnboardingPref | null {
  return raw === 'done' || raw === 'skipped' ? raw : null;
}

export function shouldShowOnboarding(input: OnboardingDecisionInput): boolean {
  if (parseOnboardingPref(input.pref) !== null) return false;
  const url = (input.llmUrl ?? '').trim();
  const model = (input.llmModel ?? '').trim();
  return url === '' || model === '';
}
