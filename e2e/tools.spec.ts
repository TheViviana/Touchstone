import { expect, test } from '@playwright/test';
import { stubBuiltinHost } from './builtin-host';

const NOTE_PATH = '/tmp/touchstone-e2e/工具草稿来源.md';
const NOTE_BODY = '# 工具草稿来源\n\n用于验证检索与工具调用共存。\n';
const DRAFT_TITLE = 'AI 整理草稿';
const FINAL_ANSWER = '已整理成草稿提案，请确认后写入审核台。';

test('对话工具卡片：propose_note 待确认、确认后仅写入 staging', async ({ page }) => {
  await stubBuiltinHost(page, {
    sources: { [NOTE_PATH]: NOTE_BODY },
    answer: FINAL_ANSWER,
    agentTools: true,
    toolCalls: [
      {
        id: 'call-draft-1',
        name: 'propose_note',
        arguments: {
          title: DRAFT_TITLE,
          markdown: `# ${DRAFT_TITLE}\n\n## 要点\n\n这是模型生成的草稿正文。\n`,
        },
      },
    ],
  });
  await page.goto('/');
  await page.getByTestId('nav-chat').click();
  await page.getByLabel('向知识库提问').fill('帮我整理一份草稿');
  await page.getByTestId('chat-send').click();

  const card = page.getByTestId('tool-call-list').getByTestId('tool-call');
  await expect(card).toHaveCount(1, { timeout: 15_000 });
  await expect(card).toHaveAttribute('data-tool', 'propose_note');
  await expect(card).toHaveAttribute('data-status', 'awaiting-confirm');
  await expect(card.getByTestId('tool-call-args')).toContainText(`标题=${DRAFT_TITLE}`);
  await expect(card.getByTestId('tool-call-result')).toContainText('等待用户确认');
  await expect(page.getByTestId('chat-messages')).toContainText(FINAL_ANSWER);

  await card.getByTestId('tool-confirm-draft').click();
  await expect(card).toHaveAttribute('data-status', 'confirmed', { timeout: 10_000 });
  await expect(card.getByTestId('tool-call-result')).toContainText('已写入待审核区（staging/）');
  await expect(card.getByTestId('tool-confirm-draft')).toHaveCount(0);

  // 草稿只进待审核区：工作台列表仍只有原来的笔记，复核台出现草稿条目。
  await page.getByTestId('nav-workspace').click();
  await expect(page.getByTestId('note-row')).toHaveCount(0);
  await expect(page.getByTestId('staging-title')).toContainText(DRAFT_TITLE);
});
