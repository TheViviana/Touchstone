# 隔离烟雾（内置引擎）

`pnpm test:smoke:isolated` 在临时工作区上启动内置检索引擎的只读 HTTP 桥（固定 `127.0.0.1:8011`、固定 `--no-embed` BM25），验证：

1. 初始重建：`/health` 返回 `drift=false`、`mode=bm25`、文档数正确；`/docs` 能列出基线文档。
2. 发布新文档：写入临时 `custom-documents` 后 `POST /reload`，`/docs` 出现新文档且 `/search` 命中。
3. 撤回文档：删除新文档后 `POST /reload`，`/docs` 不再包含它、检索归零，基线文档仍可命中。

不依赖 RAG2、AnythingLLM、Python、oMLX 或生产 8010：只使用临时目录与临时端口 8011，进程退出后端口关闭，不会读写真实工作区或生产 `custom-documents`。脚本拒绝 `TOUCHSTONE_RAG_URL` 指向 8010，也不再接受 `TOUCHSTONE_RAG_TOOLS`。

## 预期输出

```text
smoke: mode=bm25
smoke: drift=false
smoke: search_hits=1
smoke: withdraw_ok=true
smoke: ok
```

## 相关

- 内置桥本体：`scripts/rag-builtin-bridge.mjs`（`pnpm rag:bridge`，真实工作区 live 取证；默认 8011）
- 测试分层与 CI 兜底：`docs/06-TESTING.md`（CI 仍用 `tests/wiring/isolated-smoke.test.ts` 的假桥版本）
