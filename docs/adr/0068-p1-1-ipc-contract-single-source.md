# ADR 0068 · P1-1 IPC 契约单一来源：tauri-specta 单模块试点与 gate:ipc 兜底

- 状态：已实施
- 日期：2026-12-27
- 关联：ADR 0047（真机 IPC 端到端延期与补偿控制）、ADR 0059（ErrorCode 收口）、`docs/02-MODULES.md`、`docs/06-TESTING.md`、CL-253

## 背景

前端调用 Tauri 命令时，命令名靠 `gate:ipc` 静态比对 `lib.rs` 的 `generate_handler!` 与源码字面量；但命令的入参键名、返回字段结构与 Rust 侧类型仍靠手写 TypeScript 接口与局部运行时校验，字段改名或类型漂移只能在运行期暴露。P1-1 要求在单模块（`commands/trash.rs`）试点用 `tauri-specta` 从 Rust 命令签名生成前端绑定，并让 `gate:ipc` 能拦截生成物缺失、陈旧或缺少试点命令，同时保持不依赖 cargo 的静态校验。

## 决策

1. **精确锁版、单模块试点**：`src-tauri/Cargo.toml` 仅新增四项依赖变更：`tauri` 增加 `specta` feature；`tauri-specta = "=2.0.0-rc.30"`（features `["typescript"]`，保留默认 `v2`，放 `[dev-dependencies]`，仅测试/生成路径使用）；`specta = "=2.0.0-rc.29"`（features `["derive"]`）；`specta-typescript = "=0.0.16"`（`[dev-dependencies]`）。试点范围仅 `commands::trash::{trash_list, trash_restore}` 及直接类型 `TrashEntry`、`TrashRestoreResult`、`AppError`、`ErrorCode`；不迁移其余 68 条命令，不新增 npm 依赖。
2. **MSRV 提到 1.95.0**：`specta`/`specta-typescript`/`specta-serde` 声明 `rust-version = 1.95`，因此 `src-tauri/Cargo.toml` 的 `rust-version` 从 `1.77.0` 提到 `1.95.0`。本机 `rustc 1.100.1`（stable）满足；不引入 nightly 或上游补丁。MSRV 抬升的连带后果：Clippy 以 1.95 为 MSRV 后新启用 3 条建议性 lint（`manual_is_multiple_of`、`unnecessary_map_or`、`chunks_exact_to_as_chunks`），按建议修正了 3 处行为等价写法（`http_egress/stt.rs`、`jobs/prune.rs`、`rag_index.rs`），未加 `#[allow]`。
3. **运行时 handler 不变**：`lib.rs` 的 `tauri::generate_handler!` 仍是唯一运行时注册表（70 条，`commands::trash::trash_list` / `trash_restore` 原位）；`tauri-specta` 的 `Builder` 只在测试/导出路径使用，不调用 `builder.invoke_handler()`，避免 `Builder::commands` 替换语义与全量迁移。
4. **生成物与双保险新鲜度**：`src/adapters/tauri/ipc-bindings.generated.ts` 由 `pnpm gen:ipc-bindings` 调 Rust 快照测试导出并写入，头部含生成说明与 `// source-digest: sha256:<hex>`（按固定顺序哈希 `commands/trash.rs`、`trash.rs`、`error.rs` 的原始 UTF-8 字节，换行分隔）。Rust 快照测试导出到 `tempfile` 临时目录并与仓库生成文件比对正文（忽略 digest 头部），锁定生成器与依赖升级后的漂移；`gate:ipc` 用静态重算 digest 拦截缺失/陈旧/缺命令，不依赖 cargo。
5. **前端只消费类型、保留注入式运行时**：`src/adapters/tauri/diagnostics.ts` 以 `import type` 引入生成类型，把运行时校验器返回类型收敛到生成类型，并加入与 ports 类型的编译期双向可赋值断言；保留 `InvokeFn` 注入、`trash_list`/`trash_restore` 调用名与参数、`STATE_INVALID` 校验，不用生成调用桩替换运行时封装（可测性与假宿主优先）。
6. **通过标准与失败退回**：连续两次 `pnpm gen:ipc-bindings` 字节一致；`gate:ipc` 通过且能真实拦截缺失/陈旧/缺命令；`pnpm typecheck` 能拦截生成类型与 ports 漂移；`format:check`/`lint`/`typecheck`/`test:unit`/`test:coverage`/全部 gate/`cargo fmt --check`/`cargo clippy --locked --all-targets -- -D warnings`/`cargo test --locked`/`gate:rust-coverage`/`pnpm check` 全过且无阈值/金样/语料/版本号改动。任一失败条件触发时完整回退试点依赖与生成物，改为「手写类型 + 加强 `gate:ipc`」静态契约检查，不保留半套依赖。

## 约束与后果

- 好处：`trash` 模块的类型/参数契约由 Rust 单一来源生成，前端类型与生成物在 `typecheck` 时强制一致；`gate:ipc` 继续保持纯 Node 静态检查，为后续命令迁移保留路径。
- 代价：引入 rc 阶段依赖（`tauri-specta 2.0.0-rc.30` 等）与 MSRV 1.95 门槛；生成物仅覆盖 2 条命令，其余命令仍依赖现有静态名检查与手写类型。
- 生成物处理：若生成文件触发 prettier/eslint/coverage 门禁，只对该精确路径做 ignore/coverage exclude（并写明生成物原因），不改生成内容或放宽全局规则；超过 600 行则按失败处理。
- 实测证据与遗留项见本文「实测记录」节与 `docs/ChangeLog.md` CL-253。

## 实测记录（2026-12-27，Apple M5 / macOS 27.3 / rustc 1.100.1）

- **依赖与锁**：`Cargo.lock` 新增 7 个 crate：`specta 2.0.0-rc.29`、`specta-macros 2.0.0-rc.29`、`specta-serde 0.0.16`、`specta-typescript 0.0.16`、`tauri-specta 2.0.0-rc.30`、`tauri-specta-macros 2.0.0-rc.30`、`tauri-specta-pin 0.1.1`；`tauri` 仍为 `2.13.1`，`cargo metadata` 无重复版本冲突；`Cargo.toml` 的 `rust-version` 为 `1.95.0`。`cargo audit` 退出 0：0 vulnerability，仅 4 条既有 unmaintained 警告（`chrono` 与 `zbus_names`/`zvariant`/`zvariant_derive`）。
- **导出与快照**：Rust 测试 `ipc_bindings_snapshot` 导出 114 行生成物（含 `trash_list`/`trash_restore` 调用桩、`TrashEntry`/`TrashRestoreResult`/`AppError`/`ErrorCode` 类型），`cargo test --locked` 288 passed / 0 failed；`pnpm gen:ipc-bindings` 连跑两次输出均为 `gen:ipc-bindings ok (2 commands, sha256 281a50634d22)`，`cmp` 字节一致，digest 全值 `281a50634d2227babc083cc546c5c4643b99fdd5fd9f15d606573df67e0445f7`。
- **gate:ipc**：通过时输出 `ipc: ok (70 commands, 0 unmatched, 40 error codes synced, bindings: ok (2 commands))`（退出 0）；对生成物做临时篡改实测：digest 改 0 → `IPC_BINDINGS_STALE` 退出 1；删除 `trash_restore` 字面量 → `IPC_BINDINGS_COMMAND_MISSING` 退出 1；删除生成文件 → `IPC_BINDINGS_MISSING` 退出 1；还原后退出 0。`pnpm test:gates` 143 pass / 0 fail（新增 4 条 `ipc.test.mjs` 用例）。
- **typecheck 漂移拦截**：临时把生成物字段 `originalPath` 改为 `original_path`，`pnpm typecheck` 退出 2（`TS2344` 编译期断言失败 + `TS2322` 返回类型不兼容）；还原生成物后退出 0。
- **门禁与覆盖率**：`pnpm format:check`、`pnpm lint`、`pnpm typecheck`、`pnpm gate:file-size`、`pnpm gate:deps`、`pnpm gate:license`、`pnpm gate:docs`、`pnpm gate:adr`（68 docs）、`pnpm gate:changelog`、`pnpm gate:baseline`、`pnpm gate:test-count` 均通过；`pnpm test:unit` 251 文件 / 1746 用例全绿；`pnpm test:coverage` 行 98.41% / 语句 96.58% / 函数 96.90% / 分支 89.72%，`pnpm gate:coverage-delta` 行 98.41% ≥ 基线 98.41%；`pnpm gate:rust-coverage` 行 84.8841% ≥ 基线 84.7994%；`cargo fmt --check` 与 `cargo clippy --locked --all-targets -- -D warnings` 通过；`pnpm probe:launch:build` 探针 S1–S5 `5/5 PASS`。
- **生成物门禁例外**：`src/adapters/tauri/ipc-bindings.generated.ts`（114 行 < 600 行）按精确路径加入 `.prettierignore`、ESLint ignores 与 `vite.config.ts` 覆盖率 exclude（原因：Tauri Specta 原始输出含运行时辅助与生成代码，产品只 `import type`）；未修改全局规则或其它文件。

## 遗留项

- 其余 68 条命令未迁移到 `tauri-specta`；生成物只覆盖 `trash_list`/`trash_restore`。
- `tauri-specta` 处于 `2.0.0-rc` 阶段，后续升级可能改变生成物格式（Rust 快照测试 + `gate:ipc` digest 会拦截漂移，需要重新生成）。
- 未测量 release 包体/编译时间增量（dev-dependencies 不进入 release 产物，但 `tauri` 的 `specta` feature 与 `specta` 仍随 release 编译）。
- 未执行 `pnpm tauri dev` 人工界面烟雾；已用最新 debug 二进制的 `pnpm probe:launch:build`（S1–S5 真实 IPC 往返）验证启动链路，命令签名/注册表未变。
