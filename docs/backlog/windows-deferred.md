# Windows 平台后置问题清单

> 范围：P0-5 审查发现、但当前 macOS 优先因此只登记不修的两项 Windows 未来坑（R9）。
> 触发条件：开启 Windows / Linux 适配或跨平台发布前，必须逐项修复并补回归用例。

## 1. `canonicalize()` 的 `\\?\` 前缀漏进界面

- 现象：`Workspace::open` 对工作区根调用 `Path::canonicalize()`；Windows 返回扩展长度路径前缀
  `\\?\C:\...`，前端「工作区路径」「诊断包」等界面与日志会直接展示该前缀，与用户选择的路径不一致。
- 影响面：`src-tauri/src/state.rs::Workspace::open` 及所有经 `Workspace::root()` 拼出的路径展示、
  诊断包里的工作区字段、探针日志；路径比较与打开文件本身仍可用，但界面观感与跨平台一致性受损。
- 修法草案：在 `Workspace::open` 规范化后统一剥离 `\\?\` 前缀（`Path::strip_prefix(r"\\?\")` 或
  `dunce` 风格纯函数），保留 `\\?\UNC\` 的转换语义；补一条 Windows 条件编译测试断言 `root()`
  不以 `\\?\` 开头，并在诊断包导出测试中断言工作区展示为普通盘符路径。

## 2. `DiskFull` 只判 Unix errno 28

- 现象：`src-tauri/src/error.rs::map_io_error` 以 `error.raw_os_error() == Some(28)` 识别磁盘写满；
  Windows 对应错误码是 `ERROR_DISK_FULL = 112`，因此磁盘满会退化为 `INTERNAL`（且 `retryable=true`），
  用户看到「内部错误」并可能被引导重试同一写满操作。
- 影响面：错误码分流、界面提示与重试按钮（`retryable` 消费者）；Windows 上写满磁盘的诊断与恢复指引不准确。
- 修法草案：按平台映射常量（`#[cfg(unix)] const ENOSPC: i32 = 28;`、`#[cfg(windows)] const DISK_FULL: i32 = 112;`），
  在 `map_io_error` 中判定对应 `raw_os_error`；补 Windows 条件编译测试用 `from_raw_os_error(112)`
  断言映射为 `DISK_FULL` 且 `retryable=false`，并保留 Unix 28 的现有断言。
