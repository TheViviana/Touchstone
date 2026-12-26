# ADR 0063：发布构建保留行号级调试信息

- 状态：已实施
- 日期：2026-12-26
- 关联：ADR 0060（诊断与崩溃兜底）、CL-229

## 背景

`src-tauri/Cargo.toml` 此前没有显式 `[profile.release]`，Cargo 默认发布构建会 strip 调试信息。
崩溃日志只能打印 Rust backtrace 的函数地址与符号名，缺少文件与行号，线上崩溃定位只能依赖版本号反推；
而本地 `debug` 构建保留完整调试信息，无法代表真实发布产物的可诊断性。

## 决策

1. 在 `src-tauri/Cargo.toml` 追加 `[profile.release] debug = 1`，只保留行号表（line-tables-only），不携带局部变量与完整类型信息。
2. 发布产物体积作为硬约束：以 `pnpm tauri build --target aarch64-apple-darwin` 实测 `.app` 与 `.dmg` 体积，
   相对未开启时涨幅超过 15% 必须回退该配置；本次实测结果记录在 `docs/ChangeLog.md` CL-229。
3. 不引入单独的 release-debug profile 或额外 strip 步骤；后续若调整 profile，必须重新测量并更新 CL。

## 约束与后果

- 发布构建时间与链接产物体积略增，换取崩溃 backtrace 可直接定位到源码文件与行号。
- `debug = 1` 不改变优化等级（仍为 `opt-level = 3`），不改变运行时行为与打包策略。
- 体积棘轮仍由 `pnpm gate:bundle-size` 与发布记录约束；若后续依赖增长导致超过 15% 阈值，先回退本配置再处理体积膨胀来源。
