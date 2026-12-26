# ADR 0058：Rust 运行时状态收口到 AppState

- 状态：已实施
- 日期：2026-12-26
- 关联：ADR 0049（前端组合根契约）、`docs/02-MODULES.md` 三·8、CL-215

## 背景

命令层此前每条命令都调用 `workspace_root()` 与 `config::load_or_create()`：前者读 `TOUCHSTONE_WORKSPACE` 环境变量并在缺失时再读一次配置，后者每次从磁盘解析配置并应用环境变量覆盖。结果是 66 条命令各自重复读盘、重复解析路径，测试也只能靠修改全局环境变量并用全局锁串行化。

## 决策

1. 新增 `src-tauri/src/state.rs`：
   - `Workspace` 持有规范化后的工作区根路径；`Workspace::open()` 保留 `TOUCHSTONE_WORKSPACE` 优先级，先 `ensure_layout` 再 `canonicalize`。
   - `AppState` 持有 `Workspace` 与 `RwLock<Arc<AppConfig>>`；`init()` 只执行一次「解析工作区 → 读配置 → 启动副作用（迁移、回收站、MinerU 残留、任务清理、临时目录清理）」，副作用失败语义与原 `setup` 一致。
   - `config()` 克隆 Arc 后立即释放锁；`set_config()` 与 `reload_config()` 供 `config_save` 与 `config_load` 使用；测试通过 `#[cfg(test)] AppState::for_test(root, config)` 构造句柄，不跑副作用。
2. `lib.rs` 在 `setup` 中调用 `AppState::init()` 并 `app.manage(state)`；全部命令签名注入 `State<'_, AppState>`，从 `state.workspace().root()` 取工作区、从 `state.config()` 取配置。
3. `commands/rag.rs` 把核心逻辑提取为可测的私有异步函数（接收 `&AppState`），命令包装仍然保持薄壳，避免测试为构造 `tauri::State` 而绕路。

## 约束与后果

- 命令层禁止出现 `load_or_create()`、`workspace_root()`（`gate:ipc` 与代码结构检查保证）。
- 新增命令若需要工作区或配置，必须注入 `State<'_, AppState>`，不得重新读环境变量或磁盘。
- 仍保留 `#[cfg(test)] TEST_CONFIG_ENV_LOCK`：直接验证环境变量策略的配置/凭据/工作区测试需要共享串行锁，这不是运行时全局单例。

## 备选方案

- 继续每条命令读盘：实现简单但重复 IO、命令间无法共享运行期配置更新。
- 引入外部 DI 框架：超出本项目「Rust 只做宿主能力」的边界，被否决。
