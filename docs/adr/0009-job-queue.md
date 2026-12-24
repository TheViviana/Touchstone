# ADR 0009 · 任务队列：即时执行、单次收尾、jsonl 留痕

- 状态：已接受
- 日期：2026-12-21

## 背景

`Prompt.md` 5.1 要求工作区有 `.touchstone/jobs/<job-id>.jsonl`，5.4 的 `jobs` 表（`0001_init.sql`）已建但无人写入；8.3 M2 交付清单包含「任务队列」，8.1 也早已声称有 job 命令，实际缺失。M2 的导入链路是一问一答的同步调用，没有后台调度器，也没有跨进程工作者。

## 决策

- 队列语义是「建记录 + 立即执行」：`enqueue` 只落一条 `running` 记录并返回，调用方在同一调用栈内跑真实工作，再用 `finish` 收尾。不引入 `queued` 状态、不做重试调度、不持久化待执行队列。
- 状态机只有 `running → succeeded | failed`，且只允许收尾一次；重复收尾、未知 id、非法 kind/status 一律 `STATE_INVALID`。`succeeded` 必须带 `output`，`failed` 必须带 `error`，避免出现「成功但无结果」的空壳记录。
- 落盘两处，各有分工：`state.db` 的 `jobs` 表是查询事实（`status` 走 SQL，`list` 按 `started_at` 倒序取最近 N 条），`.touchstone/jobs/<job-id>.jsonl` 是逐次状态快照的追加日志，供排障与后续「展开任务详情」使用。日志只追加，不重写。
- 时间与 id 由适配器给：Rust 侧 `chrono::Local::now().to_rfc3339()` 与 `job-<uuid v4>`，与 `db.rs`、`fs_ops.rs` 的时间口径一致；内存适配器注入 `Clock`/`IdGenerator`，测试不依赖真实时间。
- 失败不静默：任务收尾本身的错误（DB 写失败、日志写失败）向上冒泡，不做「吞掉收尾错误保住原始错误」的折中；导入服务先记 `failed` 再抛原始导入错误。
- 前端接入面收窄：UI 只读 `list`，不写任务、不订阅事件。

## 否决的方案

- 引入 `queued` 与后台 worker：M2 没有长任务（导入是本地解析），加调度器会带来并发、抢占与崩溃恢复的额外状态，没有任何验收项要求。
- 只用 jsonl 不用 SQLite：`status(id)` 与「最近 N 条」要扫目录，且与 5.4 已建表冲突。
- 只用 SQLite 不写 jsonl：违反 5.1 的工作区约定，也失去按任务追状态的原始记录。
- 事件推送（`job://progress`）：M3 的发布/重建才需要进度，M2 的导入耗时在秒级，事件流现在只会增加未验证的接线面。

## 后果

- 任务记录与真实执行是同一调用栈，进程崩溃会留下 `running` 悬挂记录；查询侧如实展示 `running`，不做自动「超时判死」。
- 每次状态变化多一次文件追加与 `sync_all`，导入每个文件固定两行日志，开销可忽略。
- M3 接入发布、重建、翻译时可复用同一契约：要么把 `queued` 作为新状态另立 ADR，要么保持即时执行；两者都不需要改动 UI 的读模型。

## 验证

- `src/kernel/job.test.ts`、`src/adapters/memory/jobs.test.ts`、`src/adapters/tauri/jobs.test.ts` 覆盖状态机、去重收尾、未知 id 与 limit 截断。
- `src-tauri/src/jobs.rs` 内置测试覆盖：插入行、收尾更新行、日志两行、未知 id、重复收尾、`list` 倒序与 limit 截断。
- `src/services/import-service.test.ts` 覆盖导入成功、失败、去重三条路径都留下任务记录。

## 修订 · 2026-12-24 · 任务记录保留上限（CL-122，F10）

- 原「日志只追加，不重写」不变，但不再无限增长：启动时 `jobs::prune` 删除早于 30 天或超最新 200 条的任务行，并同步移除 `.touchstone/jobs/<job-id>.jsonl`（`RETENTION_DAYS = 30`、`MAX_RETAINED_JOBS = 200`）。
- 清理失败只记日志、不阻断启动；`list` 的默认 20 / 上限 100 查询语义不变。
- 验证：`src-tauri/src/jobs.rs` 新增 `prune_removes_expired_and_over_limit_rows_and_logs`。
