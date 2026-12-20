# 金石 Touchstone · docs/ChangeLog.md

> 用途：记录每次改动的依据、改动文件与真实验证结果，作为文档与代码一致性的唯一账本。
> 读者：编码代理、验收人、后续开发者。
> 更新：2026-12-20

## 一、规则

- 一次改动一条，编号连续，倒序排列，新的在最上面。
- 只记事实：依据、改了什么、跑了什么命令、输出是什么、结论是什么。
- 不写需求，不写计划，不写与本次改动无关的历史。
- 验证输出必须来自真实命令；未运行的命令写"未运行"。
- 文件只写在 `docs/ChangeLog.md`，仓库根目录不保留 `ChangeLog.md`。

## 二、模板

```text
### CL-<三位编号> · <YYYY-MM-DD> · <范围> · <一句话标题>

- 依据：<文件> 第 <章节>：<一句话>
- 改动文件：<逐条列出>
- 验证命令与结果：<命令> → <关键输出>，退出码 <0/非0>
- 结论：<通过 / 部分通过 / 回退>，<一句话>
- 遗留项：<没有写"无">
```

## 三、记录（倒序）

### CL-001 · 2026-12-20 · 文档基线 · 建立 v1.0 单一事实并清理旧演示

- 依据：`Prompt.md` 第一节「单一事实」；`docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md` 第十二节「起点与仓库纪律」；需求方 2026-12-20 指令"只保留一套事实，清理修改前的内容，文档纯净，不保留生成标记"。
- 改动文件：
  - 保留并作为唯一事实：`Prompt.md`（v1.0 规格）、`Plan.md`（M0–M5 里程碑）、`Implement.md`（执行指令）、`docs/ChangeLog.md`（本文件）、`docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md`（设计）、`docs/superpowers/plans/2026-12-20-touchstone-m0-m3.md`（M0–M3 任务计划）、`README.md`（入口）、`LICENSE`、`.gitignore`。
  - 更新 `.gitignore`：去掉旧脚本注释，加入 Tauri、Playwright 与测试产物目录。
  - 删除旧演示的 92 个已跟踪文件：旧源码、旧文档与 ADR、旧日志与截图、旧脚本与数据、旧构建与格式化配置、旧 CI 模板、旧的发布/贡献说明。
  - 删除本地产物：`node_modules/`、`dist/`、`backups/`、`logs/`、`.screenshots/`、`.DS_Store`。
  - 重写 `README.md`：只保留项目定义、当前状态与六个文档入口。
  - 去除 `Prompt.md`、`Plan.md`、`Implement.md`、`docs/ChangeLog.md` 的生成器 frontmatter 与生成声明脚注；设计文档与任务计划同步写入"单一事实/文档纯净"约束。
- 验证命令与结果：
  - `git status --porcelain` → 92 条 `D`（旧演示文件）、`M README.md`、5 条 `??`（`Implement.md`、`Plan.md`、`Prompt.md`、`docs/ChangeLog.md`、`docs/superpowers/`）
  - `git ls-files -d | wc -l` → `92`
  - `find . -path ./.git -prune -o -type f -print | sort` → 工作区只剩 9 个文件：`.gitignore`、`Implement.md`、`LICENSE`、`Plan.md`、`Prompt.md`、`README.md`、`docs/ChangeLog.md`、设计与任务计划各一份
  - 生成器元数据与生成声明检索（frontmatter 键、声明脚注）→ 无匹配
  - 旧事实检索（旧版本号、旧数据路径、旧演示适配器、旧故障演练文档名）→ 无匹配
  - 文档相对链接检查 → `MISSING_LINKS 0`
- 结论：通过（文档阶段）。仓库只剩 v1.0 一套事实；旧代码、旧文档、旧日志、旧数据与生成标记均已清除；未运行代码测试，因为本轮不涉及代码，且 M0 尚未开工。
- 遗留项：无。
