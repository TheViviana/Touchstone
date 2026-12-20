# Pull Request

## 关联

- 里程碑 / 缺陷：
- 设计或 ADR：

## 改动导读

- 改了什么：
- 为什么：
- 影响哪些接口 / 数据 / 契约：

## 验证证据

```text
pnpm check →
pnpm test:coverage →
pnpm gate:coverage-delta →
```

## 回归范围

- 新增测试：
- 修改测试：
- 缺陷回归用例：

## 文档同步

- [ ] `docs/ChangeLog.md` 已追加条目
- [ ] 相关 ADR / 规格 / 用户文档已同步
- [ ] `pnpm gate:docs` 通过

## 检查清单

- [ ] `pnpm check` 全绿
- [ ] 无越层依赖
- [ ] 无新增依赖或已立 ADR
- [ ] 未触碰非目标
- [ ] 无密钥、真实用户数据、构建产物入库
