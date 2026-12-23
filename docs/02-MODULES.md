# 02 · 模块清单与依赖规则

本文是架构契约：既是给人看的边界说明，也是 `gate:deps` 与 ESLint `no-restricted-imports` 的来源。改一边必须改另一边。

## 一、六层清单

| 层       | 路径            | 职责                                                                                                                                                           | 唯一公开出口            |
| -------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| kernel   | `src/kernel/`   | 领域模型与纯函数：笔记类型、状态机、覆盖判定、发布身份、引用定位、Markdown 解析与知识索引、模板、统计。零 IO、无副作用；允许无副作用的纯解析依赖（ADR 0013）。 | `src/kernel/index.ts`   |
| ports    | `src/ports/`    | 端口契约：应用需要外部世界提供什么。只有类型与接口（`NoteRepository`、`FileWatcher`、`FileDropSubscribe`、`Importer`、`Cleaner` 等）。                         | `src/ports/index.ts`    |
| adapters | `src/adapters/` | 端口实现：Tauri 文件/数据库、HTTP RAG/oMLX、PDF/HTML/EPUB 导入器、发布写入、内存实现（Keychain 属 M4，未实现）。                                               | `src/adapters/index.ts` |
| services | `src/services/` | 用例编排：工作区、导入、清洗、审核、发布、问答、翻译、写作、全景、任务。状态唯一写入口。                                                                       | `src/services/index.ts` |
| ui       | `src/ui/`       | React 组件与样式消费方：三栏、编辑器、列表、覆盖报告、发布面板、问答与引用、设置。                                                                             | `src/ui/index.ts`       |
| theme    | `src/theme/`    | 主题令牌（以 Crucible 为源）与主题状态预留出口；当前仅 `export {};`，主题单例随设置/主题功能落地。                                                             | `src/theme/index.ts`    |

非层位置：

- `src/main.tsx`：组合根，唯一允许同时 import `adapters`、`services`、`ui` 的文件。
- `src/test/`：测试夹具与 setup，不受层规则约束。
- `src-tauri/`：Rust 宿主，独立依赖图，由 `gate:deps` 的 Rust 规则约束。

## 二、依赖方向

```
ui ──→ services ──→ ports ──→ kernel
 │         │           ▲
 │         └──→ kernel │
 ├──→ theme            │
 └──→ kernel      adapters ──→ ports / kernel
                     ▲
             main.tsx（组合根）
```

依赖矩阵（行 = 发起依赖，列 = 被依赖）：

| ↓依赖→   | kernel | ports | adapters | services | ui  | theme |
| -------- | ------ | ----- | -------- | -------- | --- | ----- |
| kernel   | —      | ✗     | ✗        | ✗        | ✗   | ✗     |
| ports    | ✓      | —     | ✗        | ✗        | ✗   | ✗     |
| adapters | ✓      | ✓     | —        | ✗        | ✗   | ✗     |
| services | ✓      | ✓     | ✗        | —        | ✗   | ✗     |
| ui       | ✓      | ✗     | ✗        | ✓        | —   | ✓     |
| theme    | ✗      | ✗     | ✗        | ✗        | ✗   | —     |

`✓` 只能写层的公开出口；`✗` 由 ESLint 与 `gate:deps` 拦下。

## 三、硬性禁令

1. **kernel 零 IO**：不得 import React、Tauri、Node、任何其他层；必须能在纯 Node 里裸跑；依赖只允许无副作用的纯函数库（当前为 zod 与 micromark/mdast，见 ADR 0013）。
2. **services 只认 kernel + ports**：不得 import adapters；实现由构造参数注入。
3. **ui 不 import adapters/ports**：界面只认 services 暴露的 store 与命令。
4. **跨层禁止深路径**：不允许 `@kernel/note`、`@services/vault-store`、`../../services/x`；层内可用相对路径。
5. **状态只有一个写入口**：组件不得直接 `fetch`、`invoke`、读文件或拼领域统计。
6. **adapters 只做 IO 翻译**：不判断 verdict 文案、不算统计、不决定能否发布。
7. **theme 独立**：不依赖 kernel/services。
8. **Rust 宿主不承载业务规则**：只做文件、路径、数据库、进程、窗口与错误映射；Keychain 属 M4（未实现，接入前先立 ADR）。`run_job` 只接受白名单固定形态（索引重建，见 ADR 0026），不做「透传任意命令」的通用执行器。

## 四、强制方式

- `eslint.config.js` 用 `no-restricted-imports` 按层拦截；`scripts/gates/deps.mjs` 另有一份同名 `ALLOWED` 表，扫描 `src/**` 的 import 做静态校验。
- 三处必须一致：本文的依赖矩阵、`eslint.config.js` 的分层规则、`deps.mjs` 的 `ALLOWED`。`gate:deps` 会解析本文矩阵与 ESLint 规则，与本表逐层比对，不一致输出 `MATRIX_DRIFT <source> <layer>` 并退出 1；因此新增层或例外只需改一处而漏改其余两处，门禁会直接失败。
- 例外仅限：`src/main.tsx`、`**/*.test.{ts,tsx}`、`src/test/**/*.ts`。
- `pnpm lint` 或 `pnpm gate:deps` 失败即视为违反契约。

## 五、新增功能放哪一层

1. 是领域规则吗？→ `kernel`，纯函数 + 单测。
2. 需要外部世界（文件、网络、数据库）吗？→ 先加 `port`，再在 `adapters` 实现。
3. 要协调多步或维护状态吗？→ `services`。
4. 只关乎呈现与交互吗？→ `ui`。
5. 只关乎主题令牌吗？→ `theme`。

## 六、文件与测试

- 源码单文件不超过 600 行；超过必须拆分。
- 每层只有 `index.ts` 作为公开出口；内部文件不对外暴露。
- kernel 与 services 的行覆盖率不低于 90%，整体不低于 80%。
- 适配器测试优先使用临时目录与假 HTTP 服务，不访问真实端口。
- 新增不可逆决策时，在 `docs/adr/` 补一份 ADR，并更新本文的依赖矩阵或禁令。
