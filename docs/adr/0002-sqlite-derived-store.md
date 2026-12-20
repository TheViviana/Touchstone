# ADR 0002 · Markdown 是唯一真相，SQLite 是派生库

- 状态：已接受
- 日期：2026-12-20

## 背景

工作台需要列表、检索、任务、发布记录与问答历史。若把这些状态只存数据库，数据库损坏或迁移失败会直接丢内容；若只存文件，查询与状态流转又难以保证一致。

## 决策

- 笔记正文与 frontmatter 以 `.md` 落盘，是唯一真相。
- SQLite（`.touchstone/state.db`）只存派生元数据：`notes`、`note_versions`、`publish_records`、`jobs`、`ask_sessions`、`ask_messages`、`citations`、`settings`、`schema_migrations`。
- 删除数据库后必须能从 `library/` 的 Markdown 重建 `notes` 与 `note_versions`。
- 迁移按版本号执行，每次迁移带回滚脚本与测试；数据库损坏时提供"从 Markdown 重建"入口。

## 后果

- 任何只存在于数据库、无法从 Markdown 重建的字段都不得成为业务必需字段。
- 数据库是缓存与索引，不是备份；备份策略针对工作区文件。
- 迁移失败必须阻断启动，不得静默跳过。
- 测试使用内存或临时数据库，不读用户真实数据。

## 否决的方案

- 只用 SQLite：违反可移植与可 diff 的要求。
- 只用 JSON 索引：任务、问答历史与发布记录会退化成难以并发与查询的大文件。
- 引入 ORM：v1 查询简单，直接 SQL + 迁移更可控。

## 参考

- `docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md` 第六节
- `Prompt.md` 第五节 5.1、5.4
