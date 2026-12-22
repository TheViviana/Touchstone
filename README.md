# 金石 Touchstone

本地优先的单窗口知识工作台：Markdown 阅读与编辑、多格式导入与可验证清洗、审核后发布到本地 RAG、带引用回跳的问答、翻译与 AI 写作。

当前状态：M0 地基与 M1 Markdown 核心已验收（CodeMirror 6 编辑、保存、冲突处理、检索、结论统计、删库重建、E2E）；M2 导入与清洗 12 项验收全部达成（四格式导入器与金样、原件留存、覆盖判定与覆盖报告、待审核区闸门、手写保真基线、删块记账与逐块恢复、真实窗口落盘烟雾，CL-019～CL-025），并补齐 8.3 交付项「任务队列」（CL-027）；M1.5 阅读与编辑内核已验收（CommonMark + GFM + 项目方言、大纲/双链/反链/标签、命令面板、图片与公式、代码高亮，CL-052/CL-054）。`Prompt.md` 8.3 交付清单中的 `clean` 清洗器经 2026-12-21 裁决拆到 M4（CL-028）。发布、问答、翻译与写作仍未开工。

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
- ADR：[docs/adr/](./docs/adr/)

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
pnpm test:e2e             # Playwright 工作台流程（7 条）
pnpm test:import          # 导入夹具完整性、哈希锁定与四格式金样逐字校验
pnpm gate:rust-coverage   # Rust 行覆盖率相对基线校验
```

提交前检查由 `.githooks/pre-commit` 承担（`pnpm install` 自动安装）：只跑格式化、lint、类型与两个秒级门禁，完整门禁仍是 `pnpm check`。

许可：[LICENSE](./LICENSE)（PolyForm Noncommercial 1.0.0）
