# 隔离烟雾

`scripts/test-smoke-isolated.mjs` 在**临时目录 + 端口 8011** 上验证发布链路的外部契约：
写文档 → 重建索引 → `/reload` → `/health` 无漂移 → `/search` 命中 → 删除文档 → `/reload` → `/docs` 消失。

## 为什么必须隔离

- 生产桥在 8010、生产索引在 RAG2 的 `output/tools/bridge_chunks.jsonl`；任何写入都会污染真实知识库。
- 脚本的文档目录、索引、章节索引、清单、审计与反馈文件全部落在 `mkdtemp` 出来的临时目录，
  桥的端口固定 8011；`TOUCHSTONE_RAG_URL` 指向 8010 时脚本直接拒绝运行。
- 结束时关闭桥进程并删除临时目录，退出码只反映链路是否通过。

## 依赖

| 依赖                 | 说明                                                                           |
| -------------------- | ------------------------------------------------------------------------------ |
| Python 3 + RAG2 工具 | 默认 `/Users/zero/RAG2/output/tools`，需含 `index_build.py` 与 `rag_bridge.py` |
| oMLX（可选）         | 可用时生成带向量的索引；不可用时降级为 BM25                                    |

环境变量：

- `TOUCHSTONE_RAG_TOOLS`：RAG2 工具目录，默认 `/Users/zero/RAG2/output/tools`。
- `TOUCHSTONE_PYTHON`：Python 解释器，默认 `python3`。
- `TOUCHSTONE_LLM_URL`：oMLX 地址，默认 `http://127.0.0.1:8000/v1`，只用于探测。
- `OMLX_API_KEY`：探测请求携带的密钥，默认 `0000`。

## 两种模式

- `mode=embed`：`index_build.py` 正常向量化，索引与生产同构。
- `mode=bm25`：`index_build.py --no-embed` 只打印统计不写文件，因此脚本自建一份最小 JSONL
  （按空行切段，字段与 RAG2 兼容），只保证桥的 `reload/health/docs/search` 链路可跑；
  它不替代 RAG2 的切块与章节索引，命中结果不能用于评估检索质量。

报告里必须写明本次实际用了哪种模式。

## 期望输出

```text
smoke: mode=embed
smoke: drift=false
smoke: search_hits=1
smoke: withdraw_ok=true
smoke: ok
```

任一步失败打印 `smoke: <原因>` 并以非零码退出；桥的 stderr 带 `[bridge]` 前缀透传，
便于区分"脚本断言失败"与"桥自身启动失败"。
