# 评审记录 · 2026-12-20 · 基线工程化评估

## 一、范围

对 v1.0 文档、git 状态、工程骨架与测试治理做一次完整评估。评审输入为外部评估文档《Touchstone 项目文档通读与工程化评估》与仓库实际状态。

## 二、发现

| 编号 | 发现                                                                               | 严重度 |
| ---- | ---------------------------------------------------------------------------------- | ------ |
| R1   | git HEAD 仍含旧演示两个提交，清理未提交；CL-001 的"只留一套事实"在版本历史里不成立 | 高     |
| R2   | 5 份必需 ADR 为 0；`docs/02-MODULES.md` 缺失                                       | 高     |
| R3   | 无 CI、无门禁脚本、无真实基线；31 题回归不在仓库                                   | 高     |
| R4   | 零代码零测试，全部"已设计未编写"                                                   | 高     |
| R5   | 无用户文档，主链路依赖人工演示                                                     | 中     |
| R6   | 无提交规范、分支/PR 流程与评审留痕                                                 | 中     |
| R7   | 无发布工程、升级/回滚说明；签名/公证边界未写死                                     | 中     |
| R8   | 测试治理缺 flaky、缺陷回填、覆盖率差量、性能/启动/内存门                           | 中     |

## 三、处置

| 编号 | 处置                                                            | 证据                                                                                                       |
| ---- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| R1   | 用孤儿提交重建 `main`，旧演示从历史中移除；工作区只留 v1.0 文件 | `git log --oneline` 仅基线提交                                                                             |
| R2   | 新增 ADR 0001–0005 与 `docs/02-MODULES.md`                      | `docs/adr/`、`docs/02-MODULES.md`                                                                          |
| R3   | 新增 CI、5 个门禁脚本、31 题回归集与结构契约测试                | `.github/workflows/ci.yml`、`scripts/gates/`、`tests/fixtures/rag2/`                                       |
| R4   | 建立最小可构建前端与六层骨架，跑出真实基线                      | `pnpm check` 全绿；构建体积见 ChangeLog                                                                    |
| R5   | 新增用户手册与 FAQ                                              | `docs/04-USER-GUIDE.md`、`docs/05-FAQ.md`                                                                  |
| R6   | 新增提交规范、PR 模板、评审记录                                 | `docs/03-COMMITS.md`、`.github/PULL_REQUEST_TEMPLATE.md`                                                   |
| R7   | 新增发布工程文档，明确签名/公证永久不做                         | `docs/07-RELEASE.md`                                                                                       |
| R8   | 新增测试治理、flaky 登记、覆盖率差量与 bundle size 门           | `docs/06-TESTING.md`、`docs/flaky.md`、`scripts/gates/coverage-delta.mjs`、`scripts/gates/bundle-size.mjs` |

## 四、验证

```text
pnpm check → 全绿
pnpm test:coverage → 1 file / 1 test；领域层尚无代码，覆盖率 0%
pnpm test:contract → 3 passed
pnpm test:rag-regression → offline schema ok (31 items)
pnpm test:rag-regression --live → retCov=0.9565 (22/23)，生产 8010 只读
pnpm build → JS 223.93 kB / gzip 69.92 kB；CSS 7.40 kB / gzip 2.52 kB
```

## 五、结论

通过。R1–R8 均已有仓库内可执行证据；剩余工作属于里程碑实现，不再是文档或版本管理缺口。
