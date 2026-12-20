# ADR 0003 · 发布走 AnythingLLM 文件契约，不直接写向量库

- 状态：已接受
- 日期：2026-12-20

## 背景

RAG2 的 `index_build.py` 直接读取 AnythingLLM 的 `custom-documents`，重建 `bridge_chunks.jsonl` 与 `bridge_sections.jsonl`。金石的已审核笔记需要进入同一知识库，同时不能污染未审核草稿。

## 决策

- 只有 `library/` 中 `status=published` 且 `content_hash` 匹配正文的笔记允许发布。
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

- `docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md` 第七节 7.3–7.4、第九节 9.3
- `Prompt.md` 第六节 6.5
