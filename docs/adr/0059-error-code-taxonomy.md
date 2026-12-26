# ADR 0059：错误码收口为 ErrorCode 枚举并前后端同步

- 状态：已实施
- 日期：2026-12-26
- 关联：ADR 0058（AppState）、`Prompt.md` 6.6、CL-216

## 背景

`AppError.code` 是 `String`，Rust 侧通过字面量拼出 27 个线上错误码，其中 `HTTP_*` 9 个码前端 `ERROR_CODES` 从未登记；`STATE_INVALID` 同时承担「参数非法」「文件不存在」「索引未加载/损坏/维度不符」「内部线程失败」等多种语义。前后端错误码表靠手抄，漂移无人发现。

## 决策

1. `src-tauri/src/error.rs` 定义 `ErrorCode` 枚举，共 39 个变体：保留 18 个既有前端契约码、9 个既有 Rust 出口码、新增 12 个精确码（`FileNotFound`、`FileReadOnly`、`DiskFull`、`DbBusy`、`DbCorrupt`、`IndexNotLoaded`、`IndexStale`、`IndexDimMismatch`、`ModelUnavailable`、`NetUnauthorized`、`InvalidInput`、`Internal`）。`serde(rename_all = "SCREAMING_SNAKE_CASE")` 保证线上 JSON 字符串不变；`as_str()` 与 serde 输出一致，`ALL` 为唯一顺序源。
2. `AppError` 增加 `detail: Option<String>`（序列化时省略空值）与 `retryable: bool`；消息给人看、detail 进日志。IO 错误按 `ErrorKind` 精确映射（NotFound→FileNotFound、PermissionDenied→FileReadOnly、ENOSPC→DiskFull、InvalidInput/InvalidData→InvalidInput、Other→Internal 且 retryable），并提供 `AppError::io(code, path, error)` 携带路径与原始错误；SQLite `BUSY/LOCKED` 映射 DbBusy（retryable），`CORRUPT/NOTADB` 映射 DbCorrupt。
3. `STATE_INVALID` 分流：文件/目录/原件/任务缺失→FileNotFound；索引未加载→IndexNotLoaded；索引格式、指纹、暂存异常→IndexStale；维度不符→IndexDimMismatch；用户输入与协议参数非法→InvalidInput；模型缺失→ModelUnavailable；`spawn_blocking` join 失败与锁中毒→Internal（retryable）；并发占用、已完成任务、发布锁占用、`run_job` 白名单拒绝保留 StateInvalid。
4. 前端 `src/kernel/error-codes.generated.ts` 由 `pnpm gen:error-codes` 从 `ErrorCode::ALL` 生成；`errors.ts` 只从生成文件导入 `ERROR_CODES`，`TouchstoneError` 增加可选 `detail`/`retryable`；`http-bridge`/`media` 适配器透传 `detail`/`retryable`。
5. `gate:ipc` 增加静态同步校验：解析 `error.rs` 的枚举变体并转为 SCREAMING_SNAKE_CASE，与生成表逐项逐序比对，缺失/过期/重复/顺序漂移均失败（不依赖 CI 环境的 cargo）。

## 约束与后果

- 错误码只增不改不复用；修改枚举后必须运行 `pnpm gen:error-codes` 并更新 `Prompt.md` 6.6。
- 源码禁止 `AppError::new("...")` 字符串码字面量，必须使用 `ErrorCode` 枚举。
- 前端无需改文案逻辑即可识别精确码；`detail`/`retryable` 可选，不破坏既有 `code`/`message` 消费方。
