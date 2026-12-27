import { expect, test } from 'vitest';
import { parseOnboardingPref, shouldShowOnboarding } from './onboarding';

test('偏好为 done 或 skipped 时永不显示，坏值与缺失按未完成处理', () => {
  expect(parseOnboardingPref('done')).toBe('done');
  expect(parseOnboardingPref('skipped')).toBe('skipped');
  expect(parseOnboardingPref('broken')).toBeNull();
  expect(parseOnboardingPref(null)).toBeNull();
  expect(parseOnboardingPref(undefined)).toBeNull();

  expect(shouldShowOnboarding({ pref: 'done', llmUrl: '', llmModel: '' })).toBe(false);
  expect(shouldShowOnboarding({ pref: 'skipped', llmUrl: '', llmModel: '' })).toBe(false);
});

test('偏好未完成且没有可用模型配置（地址或模型为空）时显示', () => {
  expect(shouldShowOnboarding({ pref: null, llmUrl: '', llmModel: '' })).toBe(true);
  // 新装默认配置带接口地址但没有模型名：没有可用模型，需要引导。
  expect(shouldShowOnboarding({ pref: null, llmUrl: 'http://127.0.0.1:8000', llmModel: '' })).toBe(
    true,
  );
  expect(shouldShowOnboarding({ pref: null, llmUrl: '  ', llmModel: 'qwen3' })).toBe(true);
  expect(shouldShowOnboarding({ pref: undefined })).toBe(true);
});

test('已有可用模型配置的老用户永不弹', () => {
  expect(
    shouldShowOnboarding({
      pref: null,
      llmUrl: 'http://127.0.0.1:8000',
      llmModel: 'qwen3:8b',
    }),
  ).toBe(false);
  expect(shouldShowOnboarding({ pref: 'broken', llmUrl: ' http://x ', llmModel: ' m ' })).toBe(
    false,
  );
});
