# 00 · 文档索引

> 文档地图：按任务找文档，不在这里重复正文。新增文档必须登记在本页。
> 只保留当前有效文档；已完成里程碑的历史细节见 git 历史，CL 归档只保留编号索引。

## 一、入口与规划

| 文档                                   | 用途                                     |
| -------------------------------------- | ---------------------------------------- |
| [../AGENTS.md](../AGENTS.md)           | 编码代理入口：硬规则、命令、交付自检     |
| [../Prompt.md](../Prompt.md)           | 产品与技术规格；第七节是量化阈值唯一真源 |
| [../Plan.md](../Plan.md)               | 里程碑、验收标准与 M2 验收判定表         |
| [../Implement.md](../Implement.md)     | 当前执行状态与最近验证                   |
| [../README.md](../README.md)           | 项目概览与命令速查                       |
| [../demo/README.md](../demo/README.md) | 固定演示素材索引、演示脚本与截图约定     |

## 二、工程规范

| 文档                                                     | 用途                                             |
| -------------------------------------------------------- | ------------------------------------------------ |
| [02-MODULES.md](./02-MODULES.md)                         | 六层依赖矩阵、硬性禁令与架构图                   |
| [03-COMMITS.md](./03-COMMITS.md)                         | 分支、提交信息、本地钩子、评审留痕               |
| [06-TESTING.md](./06-TESTING.md)                         | 测试分层、回归规则、flaky 治理、覆盖率、门禁边界 |
| [07-RELEASE.md](./07-RELEASE.md)                         | 版本、发布前检查、构建分发、升级回滚             |
| [release-notes-template.md](./release-notes-template.md) | 发布说明固定章节与表达规范                       |
| [08-RAG-REGRESSION.md](./08-RAG-REGRESSION.md)           | RAG 检索/答案级回归、触发矩阵与产品回归表        |
| [10-TROUBLESHOOTING.md](./10-TROUBLESHOOTING.md)         | 依赖与环境、常见失败排障手册                     |
| [flaky.md](./flaky.md)                                   | 不稳定用例登记表                                 |
| [ChangeLog.md](./ChangeLog.md)                           | 改动账本（当前记录 + 归档索引）                  |
| [changelog/README.md](./changelog/README.md)             | 改动账本归档说明与文件索引                       |
| [changelog/2026-12.md](./changelog/2026-12.md)           | CL-001～CL-264 历史编号索引                      |

## 三、决策与设计

| 文档                                                                                                     | 用途                                                            |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| [adr/README.md](./adr/README.md)                                                                         | 架构决策索引与状态                                              |
| [09-UI-STYLE-PROMPT.md](./09-UI-STYLE-PROMPT.md)                                                         | 界面风格规范                                                    |
| [11-FOLLOWUP-OPTIMIZATION.md](./11-FOLLOWUP-OPTIMIZATION.md)                                             | M7 后续优化落地记录（最终口径与剩余项）                         |
| [proposals/2026-12-30-image-illustration-import.md](./proposals/2026-12-30-image-illustration-import.md) | 图片文件与插图类文档导入：立项与可执行改造方案                  |
| [proposals/2026-12-30-trilingual-i18n.md](./proposals/2026-12-30-trilingual-i18n.md)                     | 三语界面（简体中文｜繁體中文｜English）：整体改造方案（已实施） |
| [proposals/2027-01-01-en-crosslingual-retrieval.md](./proposals/2027-01-01-en-crosslingual-retrieval.md) | 英文问句跨语言检索增强（方案①中文子查询并跑）：评审稿（待定案） |
| [brand/](./brand/)                                                                                       | 图标母版（SVG 与 1024 PNG）                                     |
| [benchmarks/](./benchmarks/)                                                                             | PDF 引擎 A/B、内置 RAG 等基准                                   |
| [benchmarks/perf-foundation.md](./benchmarks/perf-foundation.md)                                         | 性能实测底盘：四指标口径、合成语料与基线                        |
| [reviews/2026-12-24-audit.md](./reviews/2026-12-24-audit.md)                                             | 全量审计与整改（关键证据型评审）                                |
| [reviews/2026-12-26-rag-accuracy-review.md](./reviews/2026-12-26-rag-accuracy-review.md)                 | RAG 准确率诊断与决策（关键证据型评审）                          |
| [reviews/2026-12-27-p1-4b-rerank-runtime-spike.md](./reviews/2026-12-27-p1-4b-rerank-runtime-spike.md)   | P1-4b 本地重排运行时候选评估与 go/no-go 建议                    |
| [reviews/2026-12-29-full-audit.md](./reviews/2026-12-29-full-audit.md)                                   | 全量工程化审查与整改（关键证据型评审）                          |
| [baselines/](./baselines/)                                                                               | JS/Rust 覆盖率基线、CSS 行数基线、RAG 历史                      |
| [backlog/windows-deferred.md](./backlog/windows-deferred.md)                                             | Windows 后置问题登记（`\\?\` 前缀、DiskFull 112）               |
| [reviews/](./reviews/)                                                                                   | 当前评审与审计记录                                              |
| [releases/](./releases/)                                                                                 | 版本发布说明（0.5.0～0.6.1）                                    |

## 四、使用文档

| 文档                                   | 用途     |
| -------------------------------------- | -------- |
| [04-USER-GUIDE.md](./04-USER-GUIDE.md) | 操作手册 |
| [05-FAQ.md](./05-FAQ.md)               | 常见问题 |
