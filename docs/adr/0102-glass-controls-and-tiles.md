# ADR 0102 · 液态玻璃 v3.6：控件与玻璃小格的明暗层次

- 状态：已实施
- 日期：2027-01-01
- 补充：ADR 0097（面无框、控件描边）；不改变 ADR 0096/0099/0100/0101 的几何、面无框与无外投影
- 关联：ADR 0095、CL-409

## 背景

面无框与连续降透光后，按钮、输入槽和分段按钮仍只有单层半透明底色加 1px 描边，缺少凸起/凹槽的玻璃明暗；侧栏统计小格（`.stat`）与面板底色几乎糊在一起，在浅色模式尤其缺边界。用户要求检查并优化液态玻璃下各个按钮与小格子的效果。

## 决策

1. **新增控件/小格玻璃明暗令牌**（只内阴影、不铺渐变、不添外投影）：
   - 浅色：`--glass-control-highlight: rgb(255 255 255 / 82%)`、`--glass-control-shade: rgb(23 33 48 / 6%)`、`--glass-control-shadow`（上下各 1px 内高光/内影）、`--glass-control-active-bg: rgb(255 255 255 / 92%)`、`--glass-control-active-shadow`、`--glass-pressed-shadow`（顶部内凹 + 底部反光）、`--glass-recessed-shadow`、`--glass-tile-bg: rgb(255 255 255 / 68%)`、`--glass-tile-shadow`、`--glass-accent-shadow`。
   - 深色：对应高光/内影改为低透明白与深黑：`highlight 16%`、`shade 22%`、`active-bg 16%`、`pressed inset 0 1px 2px rgb(0 0 0 / 38%)`、`tile-bg rgb(255 255 255 / 7%)`、`accent-shadow` 顶部白 36%/底部黑 22%。
   - `prefers-reduced-transparency: reduce` 时上述令牌全部回落为 `none`/实色（`--glass-tile-bg: var(--surface-2-solid)`），不残留玻璃高光。
2. **按钮与状态**：默认按钮从 `box-shadow: none` 改为 `var(--glass-control-shadow)`，active 用 `var(--glass-pressed-shadow)`，hover 沿用 `--glass-state` 底与 `--glass-state-edge` 边；主按钮/危险按钮用 `--glass-accent-shadow`，软按钮用 `--glass-control-shadow`；可编辑状态胶囊、`.rail-article__back`、`.rail-tag`、`.rail-tag-add` 用 `--glass-control` 底 + 控件内影。
3. **分段与筛选**：`.seg` 外层由 `--surface-3` 改为 `--glass-control` 底、`--glass-edge` 边与 `--glass-control-shadow`；当前段 `[aria-pressed='true']` 不再清零投影，改用 `--glass-control-active-bg` + `--glass-control-active-shadow`，非当前段 hover 用 `--glass-state`。`.verdict-filter::before` 共用外框加 `--glass-control-shadow`；`.tag-filter__chips .chip` 用控件底+内影，选中用 `--accent-soft` + `--glass-state-shadow`。
4. **输入槽凹入**：`.input`、`.chat-composer`、`.settings-nav__search` 未聚焦时 `box-shadow: var(--glass-recessed-shadow)`，与凸起按钮区分。
5. **玻璃小格**：`.stat`、`.knowledge-stat`、`.rail-link`、`.concept` 改用 `--glass-tile-bg`（浅色提亮至白 68%、深色薄白 7%）与 `--glass-tile-shadow`（上下 1px 内高光/内影），让无框面板上的小格子有清晰边界和薄玻璃厚度；`.rail-link:hover`、`.concept[data-open='true']` 等既有状态规则仍按更高优先级生效。
6. **不变项**：透光比例、背景配色与功率、10px 磨砂、3px 边带、2px 环、冷色色散、面无框/控件描边权属、浮窗去投影、几何冻结与 DOM 结构；默认关闭材质不加载这些规则。

## 后果

- 观感：按钮/胶囊/分段组有 1px 上高光与下内影的薄玻璃凸起，输入框略凹；统计小格在浅深两种模式下都能从无框面板中清楚分出，但依旧没有描边与外投影。
- 测试：`material-css.test.ts` 断言新令牌、降透明回落与规则锚点；`e2e/workspace.spec.ts` 增加小格 alpha 与双层内影、输入槽内影、软按钮内影、`verdict-filter::before` 内影断言；浅深液态玻璃视觉快照重新生成。
- 风险：WKWebView 实机若按钮高光偏亮，可只回调 `--glass-control-highlight`/`--glass-accent-shadow` 的 alpha，不取消令牌或恢复描边。
