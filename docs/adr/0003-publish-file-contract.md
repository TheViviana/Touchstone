# ADR 0003 · 发布走 AnythingLLM 文件契约，不直接写向量库

- 状态：已接受
- 日期：2026-12-20

## 背景

RAG2 的 `index_build.py` 直接读取 AnythingLLM 的 `custom-documents`，重建 `bridge_chunks.jsonl` 与 `bridge_sections.jsonl`。砚的已审核笔记需要进入同一知识库，同时不能污染未审核草稿。

## 决策

- 只有 `library/` 中 `status=published` 且 `content_hash` 匹配正文的笔记允许发布。（准入口径已由文末「修订 · 2026-12-23」取代：改为 `reviewed`/`published`，`content_hash` 不再作为准入门槛。）
- `doc_id` 只由 `note.id` 经 UUIDv5 派生；正文变化不换 ID，重复发布覆盖同一文件。
- 发布标题在发布时冻结为 `published_title`；改名或改标签走"撤回旧版 → 发布新版"，`publish-log` 保留旧标题映射。
- 写入 `custom-documents` 使用临时文件 + rename；随后执行重建、`/reload`、`/health`（`drift=false`）、`/docs` 校验。
- 任一步失败：恢复旧文档或删除新文档，重建、重载、复检；回滚失败标记知识库不一致并阻断后续发布。
- 发布硬依赖 oMLX；不可用时阻断，不写半成品、不 reload。

## 后果

- 发布是跨进程事务，必须有锁、超时、幂等与回滚。
- 自动化测试不得写入生产 `custom-documents`；真实写入只在 8011 隔离桥 + 临时目录。
- AnythingLLM 文档 JSON 结构由契约测试固定；格式变化先改适配器与 ADR。

## 否决的方案

- 直接写 LanceDB：绕过 RAG2 的切块与清单，索引漂移不可控。
- 调用 AnythingLLM 文档 API：增加 API Key 与版本耦合，当前文件契约已实测可用。
- 用正文哈希做 `doc_id`：每次修改都会产生新文档，引用与回滚都会碎片化。

## 参考

- `Prompt.md` 第六节 6.5

## 修订 · 2026-12-23 · 准入改为「reviewed / published」，`content_hash` 不再是准入门槛

- 问题：原文要求「`status=published` 且 `content_hash` 匹配正文才允许发布」自相矛盾——首次发布前笔记不可能已是 `published`；而 `content_hash` 是发布时对正文的计算产物（随后写入 `publish-log.contentHash` 与 `NoteMeta.rag.contentHash`），要求它在发布前等于正文哈希，等于禁止"改了正文再重发"，恰好取消掉重发存在的理由。
- 决策（对应 `Prompt.md` 5.2、5.3、6.2）：
  - 准入只看状态：`reviewed`（首次发布）与 `published`（重发：改名、改标签、改正文、幂等重发）可发布；`draft`、`cleaned`、`withdrawn` 一律 `STATE_INVALID`，且不写文档、不写记录。实现落在 `src/services/publish-service.ts` 的 `PUBLISHABLE`，由 `src/services/publish-service.test.ts` 锁定。
  - `content_hash` 是发布产物而非前置条件：发布时用 `contentHashOf(body)` 计算并记录；发布前不校验它与正文相等，也不要求它与上一次记录的哈希不同。
  - `Prompt.md` 5.2 的铁律「只有 `published` 且 `rag.content_hash === hash(body)` 的文档被视为『进入知识库』」保留原意：它定义"何时算已进入知识库、何时提示『已发布，内容已过期』"，不是发布准入。
  - 重发不要求标题或哈希变化：`doc_id` 只由笔记 ID 派生，重复发布覆盖同一文件（`Plan.md` M3 验收第 1 条）；改标题时新标题冻结进 `publish-log`，旧标题进 `previousPublishedTitles` 供回跳。
- 影响：本次只修正措辞与补齐回归用例；实现与既有测试本来按此口径执行，无运行时行为变化。

## 修订 · 2026-12-23 · 撤回与发布对称：失败同样回滚并复检

- 问题：正文第 16 行「任一步失败：恢复旧文档或删除新文档，重建、重载、复检」原文只被发布路径实现；撤回路径在重建/重载/校验失败时直接抛错，文档已移出 `custom-documents`、`publish-log` 已是 `withdrawn`，索引却没跟上，形成「原文没有、索引还有」的不一致。
- 决策：撤回复用发布的事务语义（`src/services/publish-verifier.ts` 的 `withdraw`）：
  - 撤回前记录旧 `publish-log` 与旧文档字节；撤回后重建失败只做文件级恢复、不 reload（R7）；重载或校验失败走完整回滚（恢复 → 重建 → 重载 → 按旧标题校验仍在 `/docs`）。
  - 恢复阶段失败调用 `publisher.rollback(record)` 把记录标 `failed` 并抛 `RAG_ROLLBACK_FAILED`，阻断后续发布，等待人工处置。
- 影响：撤回失败不再留下半撤回状态；新增 W1–W3 三条回归用例（`src/services/publish-verifier.test.ts`）。正文第 16 行的「任一步」现在同时覆盖发布与撤回。

## 修订 · 2026-12-24 · 发布态唯一真源是 publish-log，笔记 frontmatter 不承载发布态

- 问题：早期口径把 `Note.status = 'published'` 与 `Note.rag.docId` 当作"已发布"标志，但真实发布管线（`src/main.tsx`）只写 `publish-log` 与 `custom-documents`，从不回写笔记 frontmatter；`WorkspaceView` 的删除守卫据此判断导致"已发布笔记必须先撤回再删除"永远不触发，`saveCopy` 还会把原笔记的 `rag` 身份原样复制给副本。
- 决策（收口为一份状态机）：
  - 发布态以 `publish-log/<docId>.json` 的 `status`（`published` / `withdrawn` / `failed`）为唯一真源；界面、删除守卫、撤回入口、引用反查（`lookupByPublishedTitle` 只认 `published`）都只读这份记录。删除守卫在记录为 `published` 或 `failed` 时拒绝删除（后者提示先处置不一致），读不到记录时按 fail-closed 拒绝；另外存副本时重置副本的 `rag` 身份。
  - 笔记 frontmatter 的 `status` 只表达审核流：`draft` → `cleaned`/`reviewed` 由导入闸门与提质服务推进，任何生产代码不写 `published`/`withdrawn`；`NOTE_STATUSES` 中的这两个值与 `rag.*` 字段保留为历史数据兼容（旧工作区可读、schema 不收紧），不参与发布准入（准入仍见 2026-12-23 修订：`reviewed`/`published` 可发）、撤回、删除与回跳判定。`rag.workspace` 仍用于派生 `docId` 的命名空间。
  - 矩阵由 `src/services/publish-state-matrix.test.ts` 锁定：笔记状态 × 准入、记录状态 × 撤回、记录状态 × 标题反查、记录状态 × 删除守卫；装配级由 `tests/wiring/publish-wiring.test.ts` 锁定（真实 pipeline + store + ask 组装，删除守卫读同一份 publish-log）。
- 影响：不迁移、不改 schema；历史笔记里残留的 `status='published'` 或 `rag.docId` 只作为普通字段保留，不再影响行为。
