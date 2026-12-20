# ADR 0007 · 窗口尺寸与位置持久化

- 状态：已接受
- 日期：2026-12-21

## 背景

M0 手工烟雾要求“关闭重开尺寸恢复”。Tauri 2 默认只按 `tauri.conf.json` 的 `width/height` 创建窗口，用户调整尺寸后关闭再打开会回到配置值，不满足验收。

## 决策

使用官方 `tauri-plugin-window-state`（Rust 侧，v2）：

- 在 `src-tauri/src/lib.rs` 注册 `.plugin(tauri_plugin_window_state::Builder::default().build())`。
- 持久化窗口尺寸、位置与最大化状态；不持久化“可见性”，避免状态文件损坏时窗口不可见。
- 状态文件由插件写入应用配置目录，不进入工作区，不写密钥。
- 前端不调用插件命令，capability 不新增权限。

## 后果

- 关闭重开后恢复上次尺寸与位置，满足 M0 手工烟雾。
- 新增一个 Rust 运行时依赖，需随 Tauri 2 升级保持版本一致。
- 状态文件损坏时回退到 `tauri.conf.json` 的默认尺寸。

## 否决的方案

- 自写窗口事件监听 + JSON：重复实现插件能力，跨显示器与最大化边界处理风险高。
- 固定窗口尺寸：违背桌面端可缩放要求。

## 参考

- `Plan.md` M0 手工烟雾“关闭重开尺寸恢复”
- `src-tauri/tauri.conf.json` 窗口配置
