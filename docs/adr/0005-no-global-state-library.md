# ADR 0005 · 不引入全局状态库

- 状态：已接受
- 日期：2026-12-20

## 背景

工作台有工作区、编辑器、发布、问答、任务等多块状态。引入 Zustand/Redux 会形成第二套状态源，容易与 services 的用例编排和持久化脱节。

## 决策

- 不引入全局状态库。
- 领域状态由 `services` 持有，暴露 `getSnapshot()` / `subscribe()` / 命令方法。
- UI 用 `useSyncExternalStore` 订阅快照；组件内只保留纯展示状态。
- 状态只有一个写入口：services；UI 不直接 `fetch`、不直接 `invoke`、不自己拼统计。
- 测试用内存适配器注入 services，不依赖 React 全局容器。

## 后果

- 需要手写少量 store 样板，但状态边界与测试边界清晰。
- 跨页面共享状态必须经 services，不能靠 Context 私搭。
- 服务层承担更多编排职责，必须保持 kernel 纯函数可单测。

## 否决的方案

- Zustand：轻量，但仍会形成第二套状态源，且与"services 唯一写入口"冲突。
- Redux：样板与依赖过重。
- 全用 React Context：跨层注入与持久化难以约束，测试成本高。

## 参考

- `docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md` 第五节 5.2
- `docs/02-MODULES.md` 第三节
