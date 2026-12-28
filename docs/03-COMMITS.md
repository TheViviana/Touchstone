# 03 · 提交规范与评审留痕

## 一、分支

- `main` 始终保持可构建、可检查。
- 功能分支：`feat/<短描述>`；修复：`fix/<短描述>`；文档：`docs/<短描述>`；基础设施：`chore/<短描述>`。
- 每个分支只做一件事；跨里程碑的改动拆分支。
- 禁止 force push 到 `main`；禁止绕过 CI 或跳过 hooks。

## 二、提交信息

格式：

```text
<type>(<scope>): <一句话>

<可选正文：为什么、影响范围、验证命令>
```

`type` 仅允许：`feat`、`fix`、`docs`、`test`、`refactor`、`chore`、`perf`、`build`、`ci`。

破坏性变更（ADR 0070）：

- 在提交正文加页脚 `BREAKING CHANGE: <原因>`（或标题 `!` 标记并在正文说明原因），`pnpm release:notes:draft` 会把该提交放入草稿的「破坏性变更」分组并附上原因，不在类型组重复。
- `0.x` 允许破坏性变更，但目标发布说明/草稿必须含 `### 破坏性变更` 章节标注；`>=1.0.0` 严格 SemVer：breaking 必须升主版本，`feat` 至少升次版本，`fix`/`perf`/`refactor` 至少升补丁版本，版本必须严格大于上一版本；非 SemVer 或版本倒退会在打包时判为 `version-policy-failed`。
- 草稿由 `pnpm release:notes:draft` 生成，人工确认后才写入 `docs/releases/<version>.md`；提交信息本身仍由现有 `commit-msg` 钩子校验，格式不变。

要求：

- 一句话说清"改了什么"，不写"update"、"fix bug"这类空话。
- 一次提交一个意图；格式化与逻辑改动分开。
- 提交前必须跑过 `pnpm check`，输出摘要写进提交正文或 ChangeLog。
- 不提交密钥、真实用户数据、`node_modules`、`dist`、`coverage`、`reports`。

## 三、本地提交钩子

- 钩子文件在 `.githooks/`，由 `pnpm install`（`prepare` 脚本）把 `core.hooksPath` 指向它；换机器后跑一次 `pnpm install` 即可，也可单独执行 `node scripts/install-hooks.mjs`（会检查 `pre-commit` 与 `commit-msg` 两个钩子是否可执行）。
- `pre-commit` 只跑秒级、确定性检查：`format:check`、`lint`、`typecheck`、`gate:versions`、`gate:file-size`；完整门禁（含测试、构建、Rust）仍由 `pnpm check` 与 CI 负责。
- `commit-msg` 按第二节校验提交信息格式（`^(feat|fix|docs|test|refactor|chore|perf|build|ci)(\([^)]+\))?: .+`），放行 `Merge`/`Revert`/`fixup!`/`squash!`；格式不合规直接拒绝提交。
- 钩子失败必须改代码，禁止用 `--no-verify` 跳过；确需临时跳过的情形要在 PR 里写明原因。

## 四、评审

每个 PR 必须具备：

- 关联的里程碑或缺陷编号。
- 改动导读：改了哪些文件、为什么、影响哪些接口。
- 验证证据：命令与关键输出，不能只写"测试通过"。
- 回归范围：新增/修改的测试用例；缺陷修复必须附回归用例。
- 文档同步：`docs/ChangeLog.md` 条目、相关 ADR 或规格变更。

评审留痕以里程碑为单位（2026-12-21 起）：本仓库是个人项目，线性直推 `main`，不强制 PR。每个里程碑验收时写一份 `docs/reviews/<日期>-<里程碑>-review.md`，至少包含：评审人、范围、发现、处置、验证、结论。当前保留关键证据型评审：`2026-12-24-audit.md`（全量审计与整改）、`2026-12-26-rag-accuracy-review.md`（RAG 准确率诊断与决策）、`2026-12-27-p1-4b-rerank-runtime-spike.md`（本地重排运行时候选评估）；其余历史评审已随文档清理移除，结论见 `docs/ChangeLog.md` 与 git 历史。若将来改为多人协作或接受外部 PR，再恢复"每 PR 一份评审记录"并启用分支保护。

## 五、合并前检查

- [ ] `pnpm check` 全绿
- [ ] 新增行为有测试；缺陷修复有回归用例
- [ ] 覆盖率不低于基线（`pnpm test:coverage && pnpm gate:coverage-delta`）
- [ ] 文档与代码一致，`pnpm gate:docs` 通过
- [ ] 没有越层依赖，`pnpm gate:deps` 通过
- [ ] 版本四处一致（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`docs/releases/<version>.md`），`pnpm gate:versions` 通过
- [ ] `docs/ChangeLog.md` 有对应条目
- [ ] 提交信息符合本规范（`commit-msg` 钩子自动校验）
