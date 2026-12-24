# 写作测试夹具

默认单测与装配测试只读取本目录的固定输入，**不连接真实 oMLX**（`Prompt.md` §7、`docs/06-TESTING.md` §七）。

- `rewrite-tight.yaml`：提示词包夹具（合法 YAML，含 `model` / `temperature` 与两个占位符）。
- `llm-response.json`：假模型返回的固定模型名与改写正文，由 `tests/wiring/writing-fixture.test.ts` 与相关单测读取。

需要真实模型输出的验证只走 `pnpm test:live` 或人工隔离烟雾，不进入默认测试。
