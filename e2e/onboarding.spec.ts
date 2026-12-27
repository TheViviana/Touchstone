import { expect, test } from '@playwright/test';
import { stubBuiltinHost } from './builtin-host';

test('首次配置向导：跳过先写笔记并记住偏好，刷新后不再弹', async ({ page }) => {
  await stubBuiltinHost(page, { firstRun: true, memorySettings: true });
  await page.goto('/');
  await expect(page.getByTestId('onboarding')).toBeVisible();
  expect(
    await page.evaluate(() => window.localStorage.getItem('touchstone.onboarding')),
  ).toBeNull();

  await page.getByTestId('onboarding-skip').click();
  await expect(page.getByTestId('onboarding')).toHaveCount(0);
  expect(await page.evaluate(() => window.localStorage.getItem('touchstone.onboarding'))).toBe(
    'skipped',
  );

  await page.reload();
  await expect(page.getByRole('button', { name: '新建', exact: true })).toBeVisible();
  await expect(page.getByTestId('onboarding')).toHaveCount(0);
});

test('首次配置向导：检测连接成功、保存服务地址与 API Key 并完成', async ({ page }) => {
  await stubBuiltinHost(page, { firstRun: true, memorySettings: true });
  await page.goto('/');
  await expect(page.getByTestId('onboarding')).toBeVisible();

  const urlInput = page.getByTestId('onboarding-llm-url');
  await expect(urlInput).toHaveValue('http://127.0.0.1:8000');
  await urlInput.fill('http://127.0.0.1:8001');
  await page.getByTestId('onboarding-api-key').fill('sk-e2e-key');
  await page.getByTestId('onboarding-save-key').click();
  await expect(page.getByTestId('onboarding-key-status')).toContainText('已配置');

  await page.getByTestId('onboarding-probe-button').click();
  await expect(page.getByTestId('onboarding-probe-result')).toContainText('连接成功', {
    timeout: 15_000,
  });
  await expect(page.getByTestId('onboarding-saved-note')).toContainText('服务地址已保存');

  await page.getByTestId('onboarding-next').click();
  await expect(page.getByTestId('onboarding-step-2')).toBeVisible();
  await expect(page.getByTestId('onboarding-workspace')).toBeVisible();
  await page.getByTestId('onboarding-next').click();
  await expect(page.getByTestId('onboarding-step-3')).toBeVisible();
  await expect(page.getByTestId('onboarding-summary-url')).toContainText('http://127.0.0.1:8001');

  await page.getByTestId('onboarding-finish').click();
  await expect(page.getByTestId('onboarding')).toHaveCount(0);
  expect(await page.evaluate(() => window.localStorage.getItem('touchstone.onboarding'))).toBe(
    'done',
  );

  await page.reload();
  await expect(page.getByRole('button', { name: '新建', exact: true })).toBeVisible();
  await expect(page.getByTestId('onboarding')).toHaveCount(0);
});
