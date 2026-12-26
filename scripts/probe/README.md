# 真实二进制启动探针

`scripts/probe-launch.mjs` 用 Node 子进程直接拉起已构建的桌面二进制，验证只有真机启动才能覆盖的路径。

## 为什么不用 tauri-driver

`tauri-driver` 依赖 WebDriver，macOS 上没有可用的 WKWebView WebDriver，因此不做完整 E2E；现有 Playwright E2E 仍跑浏览器预览与假宿主，真实二进制由本探针做启动级验证，不重复 UI 交互。

## 探针覆盖

| 场景            | 内容                                                                                                                                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1 正常冷启动   | 15 秒内日志出现 `砚启动 v`；`state.db` 与 `.touchstone/{trash,tmp,backups}` 就绪；日志含真实 IPC 往返 `IPC 就绪：config_load` 与 `启动对账 一致`；全程不得出现 `ERROR` 级行；SIGTERM 5 秒内退出；无 `crash-*.log` |
| S2 配置损坏     | `config.toml` 写 `broken = [`；10 秒内非 0 退出；日志含 `启动初始化失败` 与 `CONFIG_INVALID`；不改写配置                                                                                                          |
| S3 工作区只读   | 工作区 chmod `0o500`；启动失败并有可读错误码；不 panic、不产生崩溃日志                                                                                                                                            |
| S4 双实例       | 第二个进程 3 秒内退出码 0；日志里 `砚启动 v` 只出现 1 次                                                                                                                                                          |
| S5 工作区被移走 | 首次用临时目录正常启动生成含临时工作区路径的 `config.toml`，退出后把工作区目录改名；不带 `TOUCHSTONE_WORKSPACE` 再启动 → 非 0 退出、日志含 `WORKSPACE_INVALID`、不重建原路径目录                                  |

每个场景都用独立 `mkdtemp` 临时目录，注入 `TOUCHSTONE_WORKSPACE` / `TOUCHSTONE_CONFIG_DIR` / `TOUCHSTONE_LOG_DIR`；脚本开头校验三个路径都在系统临时目录且含 `touchstone-probe-`，否则退出码 2，绝不触碰用户真实工作区。

## 运行

```bash
pnpm probe:launch:build   # 构建 debug 二进制（--no-bundle）后立即跑探针
pnpm probe:launch         # 已构建二进制时直接跑
```

`pnpm check` 默认不跑探针（会开窗且需要已构建二进制）；`scripts/check.mjs --probe`（`pnpm check:full` 默认带）与 `pnpm release:check:final` 会在本地接入。当前 CI 仅在 Linux 跑，没有 macOS job，因此真实二进制探针属于**发布前本地手动步骤**，不假装由 CI 覆盖。

## 失败时先看哪里

1. 场景临时目录已清理；重跑时把 `TOUCHSTONE_LOG_DIR` 指向固定临时目录可保留日志。
2. 先看 `<logs>/touchstone.log` 末尾：`启动初始化失败` 会带 `ErrorCode: message`。
3. 若有 `crash-*.log`，先看 panic payload 与 backtrace，再对照 `state.db` / `.touchstone` 布局。
4. 确认 `pnpm build` 生成的 `dist/` 存在，或重新执行 `pnpm probe:launch:build` 以避免旧二进制。
