# 砚 Touchstone

本地优先的单窗口知识工作台：Markdown 阅读与编辑、多格式导入与可验证清洗、审核后发布到本地 RAG、带引用回跳的问答、翻译与 AI 写作。

当前状态：M0 地基、M1 Markdown 核心、M2 导入与清洗、M1.5 阅读与编辑内核、M3 发布与 RAG 闭环、M3.1 工作台三视图均已验收。可用的完整闭环是：新建/导入 → 覆盖报告 → 待审核闸门 → 进入审核 → 发布（写入 `custom-documents`、重建索引、重载、校验）→ 流式问答与引用回跳 → 撤回；工作台含三视图、对话视图、全高审核台与统一视觉体系（ADR 0015～0018、CL-074～CL-077）。M4 进行中：逐段对照翻译（AI / 联网，译文卡片仅外框、不落盘）已可用，代码与公式不送模型（ADR 0023/0025、CL-098/101/108），AI 写作、`clean` 清洗器、Keychain、提示词包与译文落盘尚未交付；全景与诊断（M5）未开工；`Prompt.md` 8.3 交付清单中的 `clean` 清洗器按 2026-12-21 裁决并入 M4（CL-028）。

- 规格：[Prompt.md](./Prompt.md)
- 里程碑：[Plan.md](./Plan.md)
- 执行：[Implement.md](./Implement.md)
- 设计：[docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md](./docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md)
- 任务计划：[docs/superpowers/plans/2026-12-20-touchstone-m0-m3.md](./docs/superpowers/plans/2026-12-20-touchstone-m0-m3.md)
- 变更记录：[docs/ChangeLog.md](./docs/ChangeLog.md)

## 工程

- 模块与依赖规则：[docs/02-MODULES.md](./docs/02-MODULES.md)
- 提交规范：[docs/03-COMMITS.md](./docs/03-COMMITS.md)
- 测试治理：[docs/06-TESTING.md](./docs/06-TESTING.md)
- 发布工程：[docs/07-RELEASE.md](./docs/07-RELEASE.md)
- RAG 31 题回归：[docs/08-RAG-REGRESSION.md](./docs/08-RAG-REGRESSION.md)
- ADR：[docs/adr/README.md](./docs/adr/README.md)（索引）

## 使用

- 操作手册：[docs/04-USER-GUIDE.md](./docs/04-USER-GUIDE.md)
- FAQ：[docs/05-FAQ.md](./docs/05-FAQ.md)

## 环境

- Node 26.14.0（见 `.nvmrc`，CI 与本地同源，`pnpm gate:versions` 自动校验）
- pnpm、Rust stable（见 `rust-toolchain.toml`）
- `cargo-llvm-cov` 0.9.4（仅运行 `pnpm gate:rust-coverage` 时需要）

## 命令

```bash
pnpm bootstrap            # 校验版本口径、安装依赖并检查文档
pnpm tauri dev            # 启动桌面应用
pnpm check                # 全量检查：格式、lint、类型、门禁、测试、构建
pnpm test:e2e             # Playwright 工作台流程（条数以 e2e/ 目录实测为准）
pnpm test:import          # 导入夹具完整性、哈希锁定与四格式金样逐字校验
pnpm gate:rust-coverage   # Rust 行覆盖率相对基线校验
```

提交前检查由 `.githooks/pre-commit` 承担（`pnpm install` 自动安装）：只跑格式化、lint、类型与两个秒级门禁，完整门禁仍是 `pnpm check`。

许可：[LICENSE](./LICENSE)（PolyForm Noncommercial 1.0.0）
