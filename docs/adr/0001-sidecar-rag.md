# ADR 0001 · RAG 采用旁路集成

- 状态：已接受
- 日期：2026-12-20

## 背景

本机已有 AnythingLLM（3001）与 RAG2 检索桥（8010），后者已有索引、重排与回归门禁。金石需要自己的阅读、编辑、导入、审核与引用回跳体验，同时不能维护一个上游 fork。

## 决策

AnythingLLM 与 RAG2 作为独立进程运行，金石只通过 HTTP 与文件契约调用：

- 检索与问答：`/health`、`/docs`、`/search`、`/ask`、`/verify`、`/reload`、`/feedback`。
- 发布：写入 AnythingLLM 的 `custom-documents`，再触发 RAG2 重建与重载。
- 不修改 AnythingLLM 源码，不打包其前端，不接管其工作区管理。

## 后果

- 服务可独立升级；金石只维护适配器与契约测试。
- 需要处理两个常驻服务的健康检查、超时、锁与回滚。
- 发布链路跨进程，必须幂等、可回滚、可观测。
- AnythingLLM 文档格式变化由契约测试锁定；升级前必须跑 `test:contract`。

## 否决的方案

- Fork AnythingLLM：上游更新频繁，UI 与主题冲突，维护成本高于收益。
- 纯浏览器应用：无法可靠读写本地目录、监听文件、使用 Keychain。
- Electron 壳：包体与内存更高，没有额外收益。

## 参考

- `docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md` 第四节、第九节
- `Prompt.md` 第六节 6.4
