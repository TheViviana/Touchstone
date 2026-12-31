import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { DEFAULT_E2E_ANSWER, importReviewedNote, stubBuiltinHost } from './builtin-host';

const ANSWER = DEFAULT_E2E_ANSWER;
const NOTE_PATH = '/tmp/touchstone-e2e/备份策略.md';
const NOTE_BODY = '# 备份策略\n\n## 频率\n\n每周做一次全量备份，增量每日。\n';
/** 与 `publishedTitle()` 同格式：笔记无标签时落在「未分类」。 */
const LIVE_DOC = '砚/未分类/备份策略.md';

async function publishBackupNote(page: Page): Promise<void> {
  await importReviewedNote(page, {
    path: NOTE_PATH,
    name: '备份策略.md',
    title: '备份策略',
    body: NOTE_BODY,
  });
  await page.getByTestId('publish-action').click();
  await expect(page.getByTestId('publish-success')).toContainText('发布成功', { timeout: 15_000 });
}

test('对话视图：内置检索流式回答、引用检查器、回跳工作台与自定义分组', async ({ page }) => {
  await stubBuiltinHost(page, {
    sources: { [NOTE_PATH]: NOTE_BODY },
    answer: ANSWER,
  });
  await page.goto('/');
  await publishBackupNote(page);

  await page.getByTestId('nav-chat').click();
  await page.getByLabel('向知识库提问').fill('备份怎么做');
  await page.getByTestId('chat-send').click();
  await expect(page.getByTestId('chat-messages')).toContainText(ANSWER, { timeout: 15_000 });

  const inspector = page.getByTestId('citation-inspector');
  const items = inspector.getByTestId('citation-item');
  const chips = page.getByTestId('citation-chip');
  // 回答完成后右侧列出引用但不默认高亮；底部只显示文档图标，不显示数字。
  await expect(items).toHaveCount(1);
  await expect(items.first()).toHaveAttribute('data-active', 'false');
  await expect(chips.first()).toHaveText('');

  await chips.first().click();
  await expect(items.first()).toHaveAttribute('data-active', 'true');
  await expect(inspector).toContainText(LIVE_DOC);
  await expect(inspector).toContainText('备份策略 / 频率');
  await expect(inspector).toContainText(ANSWER);
  await page.getByTestId('citation-open').click();

  await expect(page.getByLabel('笔记标题')).toHaveValue('备份策略');

  // 点击消息区空白清除高亮，直到再次点击引用才恢复定位。
  await page.getByTestId('nav-chat').click();
  await page.getByTestId('chat-messages').click({ position: { x: 4, y: 4 } });
  await expect(items.first()).toHaveAttribute('data-active', 'false');
  await chips.first().click();
  await expect(items.first()).toHaveAttribute('data-active', 'true');

  // 自定义对话分组：新建文件夹并把问答标题拖进去。
  await page.getByTestId('chat-new-group').click();
  await page.getByLabel('分组名称').fill('运维');
  await page.getByTestId('chat-group-create-submit').click();
  await expect(page.getByTestId('chat-folder')).toContainText('运维');
  await page.dragAndDrop('[data-testid="chat-session-item"]', '[data-testid="chat-folder"]');
  await expect(page.getByTestId('chat-folder').getByTestId('chat-session')).toHaveCount(1);
});

test('知识库视图：内置索引健康、文档列表、原文检索与答案校验', async ({ page }) => {
  await stubBuiltinHost(page, {
    sources: { [NOTE_PATH]: NOTE_BODY },
    answer: ANSWER,
  });
  await page.goto('/');
  await publishBackupNote(page);
  await page.getByTestId('nav-knowledge').click();

  const status = page.getByTestId('knowledge-status');
  await expect(status.locator('.knowledge-stat__value').first()).toHaveText(/^[1-9]\d*$/);
  await expect(status).toContainText('无漂移');
  await expect(status).toContainText('builtin-bm25-vector-rrf');

  const docs = page.getByTestId('knowledge-docs');
  await expect(docs).toContainText(LIVE_DOC);
  await expect(docs).toContainText('已索引文档：1 篇');
  await expect(page.getByTestId('knowledge-doc-group-name')).toHaveText(['未分类']);
  await expect(page.getByTestId('knowledge-doc-group-count')).toHaveText(['1 篇']);
  await expect(page.getByTestId('knowledge-doc')).toHaveCount(1);

  await page.getByLabel('搜索已索引文档').fill('备份');
  await expect(page.getByTestId('knowledge-doc')).toHaveCount(1);
  await page.getByLabel('搜索已索引文档').fill('不存在');
  await expect(page.getByTestId('knowledge-doc')).toHaveCount(0);
  await expect(page.getByText('没有匹配「不存在」的已索引文档。')).toBeVisible();
  await page.getByLabel('搜索已索引文档').fill('');
  await expect(page.getByTestId('knowledge-doc')).toHaveCount(1);

  await page.getByTestId('settings-shortcut-rag').click();
  await page.getByLabel('目录自动标签').selectOption('full');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('knowledge-doc-group-name')).toHaveText(['砚/未分类']);

  await page.getByTestId('knowledge-search-input').fill('备份');
  await page.getByTestId('knowledge-search-submit').click();
  await expect(page.getByTestId('knowledge-hit')).toContainText(ANSWER);

  await page.getByTestId('knowledge-verify-answer').fill(ANSWER);
  await page.getByTestId('knowledge-verify-submit').click();
  await expect(page.getByTestId('knowledge-verify-result')).toContainText('判定：all_traceable');
  await expect(page.getByTestId('knowledge-verify-result')).toContainText('覆盖 100%');
  await expect(page.getByTestId('knowledge-verify-sentence')).toContainText(LIVE_DOC);
});

test('最近任务浮层位于主体上层，不被工作区遮挡', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('最近任务').click();
  const popover = page.getByRole('dialog', { name: '最近任务' });
  await expect(popover).toBeVisible();
  const box = await popover.boundingBox();
  expect(box).not.toBeNull();
  const topmost = await page.evaluate(
    ({ x, y }) => {
      const element = document.elementFromPoint(x, y);
      return element?.closest('[role="dialog"]')?.getAttribute('aria-label') ?? null;
    },
    { x: (box?.x ?? 0) + 24, y: (box?.y ?? 0) + 24 },
  );
  expect(topmost).toBe('最近任务');
});

test('液态玻璃开启后窗口与卡片透色，设置弹窗不被窗口裁剪', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('touchstone.material', 'on'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-material', 'on');
  await expect(page.locator('.liquid-backdrop')).toBeVisible();
  const styles = await page.evaluate(() => {
    const read = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const style = getComputedStyle(element);
      const before = getComputedStyle(element, '::before');
      const after = getComputedStyle(element, '::after');
      return {
        bg: style.backgroundColor,
        image: style.backgroundImage,
        backdrop: style.backdropFilter,
        radius: style.borderRadius,
        // v2：底色与磨砂搬进内缩 band 的 ::before，边缘带由 mask 挖环的 ::after 承担。
        beforeBg: before.backgroundColor,
        beforeBackdrop: before.backdropFilter,
        beforeInset: before.top,
        afterContent: after.content,
        afterImage: after.backgroundImage,
        afterBackdrop: after.backdropFilter,
      };
    };
    const root = getComputedStyle(document.documentElement);
    return {
      sidebar: read('.sidebar'),
      editor: read('.editor'),
      card: read('.stat'),
      backdrop: getComputedStyle(document.querySelector('.fluid-backdrop') as Element).filter,
      radius: root.getPropertyValue('--r-card').trim(),
      gap: root.getPropertyValue('--gap').trim(),
    };
  });
  // 面保持平整：窗口与卡片不再铺渐变，底色与磨砂只在容器内部的覆盖层里。
  expect(styles.sidebar?.image).toBe('none');
  expect(styles.editor?.image).toBe('none');
  expect(styles.card?.image).toBe('none');
  expect(styles.backdrop).toContain('blur(1px)');
  // 几何冻结（ADR 0095）：材质开关不改缝隙与圆角，窗口面板不再左移或变大。
  expect(styles.radius).toBe('12px');
  expect(styles.gap).toBe('3px');
  expect(styles.sidebar?.radius).toBe('12px');
  // 面板自身不写 backdrop-filter，磨砂在 inset 3px 的 ::before 上（最外 3px 保持清晰）。
  expect(styles.sidebar?.backdrop).toBe('none');
  expect(styles.editor?.backdrop).toBe('none');
  expect(styles.sidebar?.bg).toBe('rgba(0, 0, 0, 0)');
  expect(styles.sidebar?.beforeInset).toBe('3px');
  expect(styles.sidebar?.beforeBackdrop).toContain('blur(5px)');
  expect(styles.sidebar?.beforeBackdrop).not.toContain('blur(6px)');
  expect(styles.editor?.beforeBackdrop).toContain('blur(5px)');
  // 内部磨砂从 24px 降到 5px，底色透明度抬到可读性下限（不透明度 ≥ 70%）。
  expect(styles.sidebar?.beforeBg).toMatch(/\/\s*(0\.7[0-9]?|0\.[89][0-9]?)\)/);
  expect(styles.card?.backdrop).toContain('blur(5px)');
  // 收口归零后边缘带才是唯一的光学边：band 环只做 1px 采样。
  expect(styles.sidebar?.afterContent).toBe('""');
  expect(styles.sidebar?.afterImage).toBe('none');
  expect(styles.sidebar?.afterBackdrop).toContain('blur(1px)');

  // 浮层（任务浮层 / 命令面板）同样只消费液态玻璃令牌：正面平整、半透明、带模糊。
  const popoverStyle = (selector: string) =>
    page.evaluate((sel) => {
      const element = document.querySelector(sel);
      if (!element) return null;
      const style = getComputedStyle(element);
      const before = getComputedStyle(element, '::before');
      return {
        image: style.backgroundImage,
        backdrop: style.backdropFilter,
        bg: style.backgroundColor,
        beforeBackdrop: before.backdropFilter,
        beforeBg: before.backgroundColor,
        // 几何冻结：材质层不得接管浮层自身的定位方式。
        position: style.position,
      };
    }, selector);

  await page.getByLabel('最近任务').click();
  const taskMenu = page.getByRole('dialog', { name: '最近任务' });
  await expect(taskMenu).toBeVisible();
  const taskStyles = await popoverStyle('.task-menu__popover');
  expect(taskStyles?.image).toBe('none');
  expect(taskStyles?.backdrop).toBe('none');
  expect(taskStyles?.beforeBackdrop).toContain('blur(5px)');
  expect(taskStyles?.beforeBg).toMatch(/\/\s*0?\.9\d+\)/);
  expect(taskStyles?.position).toBe('absolute');
  await page.keyboard.press('Escape');
  await expect(taskMenu).toBeHidden();

  await page.getByLabel('命令面板').click();
  const palette = page.getByRole('dialog', { name: '命令面板' });
  await expect(palette).toBeVisible();
  const paletteStyles = await popoverStyle('.palette');
  expect(paletteStyles?.image).toBe('none');
  expect(paletteStyles?.backdrop).toBe('none');
  expect(paletteStyles?.beforeBackdrop).toContain('blur(5px)');
  expect(paletteStyles?.beforeBg).toMatch(/\/\s*0?\.9\d+\)/);
  expect(paletteStyles?.position).toBe('relative');
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();

  await page.getByRole('button', { name: '设置', exact: true }).click();
  const dialog = page.getByTestId('settings-dialog');
  await expect(dialog).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        document.querySelector('[data-testid="settings-overlay"]')?.parentElement === document.body,
    ),
  ).toBe(true);
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box?.width ?? 0).toBeGreaterThan(600);
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  const topmostDialog = await page.evaluate(
    ({ x, y }) =>
      document.elementFromPoint(x, y)?.closest('[data-testid="settings-dialog"]') !== null,
    { x: (box?.x ?? 0) + (box?.width ?? 0) / 2, y: (box?.y ?? 0) + (box?.height ?? 0) / 2 },
  );
  expect(topmostDialog).toBe(true);

  // 浮层正面平整、只消费液态玻璃令牌（原源码断言改为计算样式断言）。
  const modalStyle = await page.evaluate(() => {
    const element = document.querySelector('[data-testid="settings-dialog"]');
    if (!element) return null;
    const style = getComputedStyle(element);
    const before = getComputedStyle(element, '::before');
    return {
      image: style.backgroundImage,
      backdrop: style.backdropFilter,
      bg: style.backgroundColor,
      beforeBackdrop: before.backdropFilter,
      beforeBg: before.backgroundColor,
    };
  });
  expect(modalStyle?.image).toBe('none');
  expect(modalStyle?.beforeBackdrop).toContain('blur(5px)');
  expect(modalStyle?.bg).toBe('rgba(0, 0, 0, 0)');
  expect(modalStyle?.beforeBg).toMatch(/\/\s*0\.9\d+\)/);
});
