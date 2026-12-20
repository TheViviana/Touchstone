# 08 · RAG 31 题回归

## 一、来源

`tests/fixtures/rag2/gold_set_v2.json` 来自本机 RAG2 的回归集，共 31 题，覆盖事实、多跳、诱饵与拒答四类。它是知识库检索质量的可追踪基线，随仓库演进，不再依赖外部目录。

## 二、结构

- `meta`：索引快照信息（块数等）。
- `items[]`：`id`、`type`、`q`、`doc`、`keys`、`answer_keys`。
- `type=fact|multi`：必须给出期望文档与答案键；参与检索覆盖率。
- `type=bait`：诱饵题，答案必须纠正错误前提。
- `type=refuse`：应拒答；不参与文档覆盖率。

## 三、命令

```bash
# 只校验结构与题数，不访问服务；CI 默认执行
pnpm test:rag-regression

# 对真实桥计算检索覆盖率；需要 8010 在线
pnpm test:rag-regression --live
```

阈值：`RAG_RET_COV_MIN`，默认 `0.95`。报告写入 `reports/rag-regression.json`（不入库）。

## 四、口径

- 检索覆盖率 = 期望文档出现在 `/search` 前 8 条命中的题数 / `fact|multi` 题数。
- 拒答题不参与覆盖率，另由答案级测试检查是否拒答。
- 真实写入只允许隔离桥 8011；生产 8010 只读。
- 基线数字在 M3 首次真实运行时写入本节与 `docs/ChangeLog.md`，之后不得无说明下降。

## 五、演进

- 新增题目必须同时给出期望文档与答案键。
- 修改索引策略、切块或嵌入模型时，必须重跑并记录差异。
- 题目删除或口径变化必须先改本节并说明原因。
