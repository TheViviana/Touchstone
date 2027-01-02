# ADR 0103 · 常青 Markdown 最小闭环：同步状态派生与一键保存并更新知识库

- 状态：已实施
- 日期：2027-01-02
- 关联：`Prompt.md` 5.3 状态机、6.1 kernel、9.7 界面信息架构；ADR 0003（发布记录为唯一真源）、ADR 0074（Markdown 唯一真相）；CL-438

## 背景

Markdown 笔记可以在工作台持续编辑，但发布到本地 RAG 后，界面只显示「已发布/已撤回」，用户无法一眼看出当前正文是否已经同步到知识库。已发布笔记修改后既没有显式的「内容已修改，知识库仍是旧版」提示，也没有从编辑器直接保存并更新知识库的入口；需要用户手动保存、再点发布，容易把未保存的编辑或旧版本送进索引，也难以在列表中集中找到待同步笔记。

P0-3 要求在不改变「未审核笔记不得进入 RAG、保存不自动发布」两条底线的前提下，建立可派生、可显示、可一键更新且有失败回滚的最小常青闭环。

## 决策

1. **同步状态是只读派生，不落盘**：新增 kernel 纯函数 `deriveSyncState(input)` 与 `isPendingSync(state)`（`src/kernel/sync-status.ts`），输入为 `noteStatus`、publish-log 最新记录（`status` + `contentHash`）、当前正文 SHA-256（未算出时为 `null`）与界面暂态 `syncing`/`failed`；输出六态：`draft`（草稿）、`pending-review`（待审核）、`synced`（已同步）、`stale`（已过期）、`syncing`（同步中）、`failed`（同步失败）。
   - 暂态优先：`syncing` → `syncing`；`failed` → `failed`；
   - `draft`/`cleaned`/`withdrawn` → `draft`；
   - publish-log 记录 `status='failed'` → `failed`；
   - 有效发布记录（`status='published'`）且当前哈希已知且不等于记录 `contentHash` → `stale`；相等或当前哈希未知（历史兼容/测试桩）→ `synced`；
   - `reviewed` 且无有效发布记录（含已撤回）→ `pending-review`；
   - 历史导入的 `published` 笔记无 publish-log 记录时视为 `synced`。
   - `isPendingSync(state)` 仅对 `pending-review`、`stale`、`failed` 返回真，用于「只看待同步」筛选；草稿与同步中不计入。
2. **一键保存并更新知识库走服务层**：新增 `NoteSyncService.saveAndPublish(noteId, locale?)`（`src/services/note-sync-service.ts`），先校验 `noteId` 是当前活动笔记，调用 `WorkspaceStore.save()` 落盘（保存失败直接拒绝，不调用发布管线），再用保存后的最新笔记调用 `PublishPipeline.publish(note, locale)`，复用既有「发布锁 → `/health` 与 oMLX 预检 → 写文档 → 重建 → 重载 → 校验 → 失败回滚」事务；不绕过审核准入（仅 `reviewed`/`published` 可发布），不新增自动发布默认行为。
3. **界面状态与动作**：
   - 笔记头部主行增加同步状态胶囊（`data-testid="sync-status"`）；`stale` 时在头部显示「内容已修改，知识库仍是旧版」（`data-testid="sync-hint"`）。
   - 左侧列表每行显示同步状态标记（`data-testid="note-sync"`），并新增「只看待同步」筛选按钮（`data-testid="sync-filter"`，`aria-pressed`）过滤 `isPendingSync` 为真的笔记；空结果给专门文案。
   - 发布面板保留既有「发布」「撤回」按钮，并新增一键「保存并更新知识库」按钮（`data-testid="sync-action"`）：`reviewed` 或已发布笔记可见；点击后经 `NoteSyncService` 保存并发布，期间头部显示「同步中」，失败显示「同步失败」且保留旧索引（发布管线回滚），成功后状态回到「已同步」。发布失败时旧索引仍可用，错误文案给出下一步。
   - 保存动作本身只落盘笔记，不触发发布；未审核笔记仍被审核闸门拦截。
4. **哈希口径**：继续使用 `contentHashOf(body)`（SHA-256，与 publish-log `contentHash` 同源）；界面层按需异步计算已发布/已发布历史笔记的当前哈希并缓存，未算出时不误报 `stale`。历史 `status='published'` 且无记录时保持 `synced` 兼容。

## 后果

- 好处：编辑已发布 Markdown 后立即看到「已过期 / 内容已修改，知识库仍是旧版」，可一键保存并更新知识库；列表可按待同步筛选；失败不破坏旧索引。
- 代价：界面层需要为已发布笔记异步计算正文 SHA-256（已按正文缓存，避免重复计算）；同步失败状态是界面暂态，重启后由 publish-log 与哈希重新派生（保存后的正文与旧记录哈希不同会显示 `stale`）。
- 不做的事：不把同步状态写入 frontmatter（Markdown 唯一真相不变）；不新增自动发布/后台定时同步；不新增 RAG 索引协议或错误码；不改发布管线事务与回滚语义；不改草稿/导入审核闸门。

## 复核

- 复核日期：同步状态派生规则或发布事务变化时
- 复核输入：`pnpm test:unit`（`sync-status`、`note-sync-service`、UI 测试）与常青闭环集成测试；`pnpm check`
