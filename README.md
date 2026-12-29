# 砚 Touchstone

本地优先的单窗口知识工作台：Markdown 阅读与编辑、多格式导入与可验证清洗、审核后发布到本地 RAG、带引用回跳的问答、翻译与 AI 写作。

当前状态：M0–M6 已验收（含 M4 翻译与 AI 写作、M5 全景/模块与诊断），当前版本 0.6.1。默认 `rag_engine='builtin'`：切块、索引、检索、引用回跳与重排降级由应用自身实现，外部 8010 桥仅作过渡，RAG2 桥与 AnythingLLM 不再是运行时依赖。完整闭环：新建/导入 → 覆盖报告 → 待审核闸门 → 发布（写入 `custom-documents`、重建索引、重载、校验）→ 流式问答与引用回跳 → 撤回；并支持三视图与独立对话、逐段翻译与 AI 写作、项目全景/模块注册表/诊断与数据库重建、图像生成、语音朗读与输入、模型路由、上下文检索、引用核验、本地隐私网关、长期回忆、受控工具调用、应用内更新与回滚（ADR 0045～0055、0074～0076）。M7 后续优化已实施，剩余项见 [Plan.md](./Plan.md) M7。

- 规格：[Prompt.md](./Prompt.md)
- 里程碑：[Plan.md](./Plan.md)
- 执行：[Implement.md](./Implement.md)
- 文档地图：[docs/00-INDEX.md](./docs/00-INDEX.md)
- 编码代理入口：[AGENTS.md](./AGENTS.md)
- 排障手册：[docs/10-TROUBLESHOOTING.md](./docs/10-TROUBLESHOOTING.md)
- 变更记录：[docs/ChangeLog.md](./docs/ChangeLog.md)（历史编号索引在 `docs/changelog/`）
- 下载安装：[GitHub Releases](https://github.com/TheViviana/Touchstone/releases)（当前仅 macOS ad-hoc 签名，首次打开需右键选择「打开」或在系统设置中放行，详见[用户指南](./docs/04-USER-GUIDE.md)）

## 工程

- 模块与依赖规则：[docs/02-MODULES.md](./docs/02-MODULES.md)
- 提交规范：[docs/03-COMMITS.md](./docs/03-COMMITS.md)
- 测试治理：[docs/06-TESTING.md](./docs/06-TESTING.md)
- 发布工程：[docs/07-RELEASE.md](./docs/07-RELEASE.md)
- RAG 60 题 v3 回归（fact 30 / multi 12 / bait 8 / refuse 10）：[docs/08-RAG-REGRESSION.md](./docs/08-RAG-REGRESSION.md)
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

提交前检查由 `.githooks/pre-commit`（格式化、lint、类型与两个秒级门禁）与 `.githooks/commit-msg`（提交信息格式）承担，`pnpm install` 自动安装；完整门禁仍是 `pnpm check`，CI quality 跑 `node scripts/check.mjs --ci`。

许可：[LICENSE](./LICENSE)（PolyForm Noncommercial 1.0.0）
