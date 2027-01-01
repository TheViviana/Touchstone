# 09 · 界面风格提示词（Ember2 原型风格 · 砚改版）

- 版本：**当前规范（决策锁定版）**，可直接整篇作为提示词使用
- 已锁定：**强调色＝橙** · **默认主题＝浅色** · **液态玻璃令牌保留为可选开关（默认关）**

---

## 1. 风格定位与硬规则

**一句话**：浅冷灰的窗口底上，所有内容都是一张白卡片，卡片之间只隔 3px；一切控件 28px 高；橙色只负责主操作、当前选中、焦点三件事。

**数字速查（先记这 13 个，改样式时反复用）**

| 项                                               | 值                                 |
| ------------------------------------------------ | ---------------------------------- |
| 窗口内边距 / 卡片间距（`--gap`）                 | **3px**（同一个值）                |
| 卡片圆角 / 内嵌卡圆角 / 控件圆角 / 胶囊          | 12 / 10 / 7 / 999                  |
| 卡片内边距 / 内嵌卡内边距                        | 12 / 10                            |
| 面板头高 / 编辑工具栏高 / 细条高                 | 36 / 40 / 32                       |
| 顶栏卡高 / 状态栏卡高 / 左导航宽                 | 36 / 28 / 52                       |
| 所有控件高度（按钮、输入、下拉、分段、图标按钮） | **28px**                           |
| 图标尺寸                                         | 16（按钮内）/ 18（左导航、空态）   |
| 字号                                             | 11 / 12 / 13 / 14 / 18 / 22        |
| 字重                                             | 400 / 500 / 600                    |
| 过渡                                             | 140ms `cubic-bezier(.2,.75,.25,1)` |

**八条硬规则**（与后文冲突时以本节为准）：

1. **卡片是唯一的一级容器。** 顶栏、左导航、三栏面板、状态栏都是卡片（`--surface-1` + 1px `--line` + 12px 圆角 + 顶缘 `--specular`），卡片**没有外投影**；卡片之间、窗口四边一律 3px 的 `--surface-0` 缝（由 `--gap` 统一控制，见 ADR 0020）。
2. **卡片只有两层。** 一级卡片（面板/页签/面板级区块）→ 内嵌卡（`--surface-2` 底 + 1px `--line` + 10px 圆角）。不允许第三层嵌套；列表行不是卡（见 §5.3）。
3. **默认浅色。** `index.html` 的 `<html>` 写 `data-theme="light" data-material="off"`；`tokens.css` 的 `:root` 本身就是浅色值，深色只写在 `:root[data-theme='dark']` 下；`useTheme` 无存储时回退 `light`。
4. **橙是唯一强调色。** 只用三处：实心主按钮（`.button--accent`）、当前选中（`--accent-soft` 底 + `--accent-ink` 字）、焦点环。**任何卡片、面板、编辑器容器都不许用橙色描边**；一屏最多一枚实心主按钮。
5. **一切控件 28px 高、字号只取六档。** 按钮不许 30/32/36；字号不许出现 10.5 / 11.5 / 12.5 / 13.5。
6. **左导航是线性 SVG 图标，不是字符。** 36×36 图标按钮、18px 内联 SVG（`stroke-width="1.6"`、`fill="none"`、圆头圆角），图标下面不放文字。
7. **折叠 = 栏位消失。** 收起知识库/审核台的按钮是**编辑卡工具栏两端的两枚独立 28px 图标按钮**（常驻可见）；收起后 `display: none` 整个栏位，网格列同步减少，**不保留 44px 竖条、不保留竖排文字**。面板节点仍挂载（用 `hidden`），保住滚动位置与单测。
8. **玻璃默认关。** 默认全部界面（卡片、浮层、输入/按钮）使用不透明实色与 `--pop-blur: none`；仅在 `html[data-material="on"]` 时把全部表面令牌切为半透明，容器自身只留 1px 发丝边，内部是 `--band: 3px` 清晰边带 + `--lens-blur: 5px` 磨砂 + `--ring-blur: 1px` 边缘采样，收口（顶光/内影/彩边/短影）全部归零；开启前后几何完全一致（12/10/3px），同时挂载流体动态背景（画布仅 1px 模糊）；固定弹层已 Portal 到 body；`prefers-reduced-transparency: reduce` 下四参数归零并回落实色。

**边界**：只改视觉；不改路由、服务、端口、数据契约；不新增运行时依赖（图标内联 SVG）；不删改 `data-testid` / `role` / `aria-pressed`；四个折叠按钮的可访问名保持「收起知识库 / 展开知识库 / 收起阅读与审核 / 展开阅读与审核」（随状态切换，按钮位置从栏内移到编辑卡工具栏，`App.test.tsx` 无需改断言）。

---

## 2. 设计令牌（直接替换 `src/styles/tokens.css`）

> 浅色窗口底比原型 `#f5f7f9` 略压深一档到 `#edf0f4`；深色用中性深灰四层（`#23262b` 窗口底 / `#2c3037` 卡片 / `#343941` 内嵌卡 / `#3d434c` 控件），不用近黑。层间明度差保证 3px 缝下仍看得出「一张张卡」。其余色值均取自原型。

```css
:root {
  --font-sans:
    -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI Variable Text', 'Segoe UI',
    'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei UI', 'Noto Sans SC', system-ui, sans-serif;
  --font-mono: 'SF Mono', 'Cascadia Mono', 'Cascadia Code', Consolas, ui-monospace, monospace;
  --font-serif:
    ui-serif, 'Iowan Old Style', 'Palatino Linotype', Palatino, 'Times New Roman', serif;

  /* 字号 6 级 */
  --fs-11: 11px;
  --fs-12: 12px;
  --fs-13: 13px;
  --fs-14: 14px;
  --fs-18: 18px;
  --fs-22: 22px;

  /* 圆角 */
  --r-xs: 4px;
  --r-sm: 6px;
  --r-ctl: 7px;
  --r-inner: 10px;
  --r-card: 12px;
  --r-window: 14px;
  --r-pill: 999px;

  /* 统一控件高度：只有这一个 */
  --ctl-h: 28px;

  /* 壳与间距 */
  --gap: 3px;
  --titlebar-h: 36px;
  --statusbar-h: 28px;
  --railnav-w: 52px;
  --sidebar-w: 244px;
  --railpanel-w: 316px;
  --card-pad: 12px;
  --inner-pad: 10px;

  /* 动效 */
  --dur: 140ms;
  --ease: cubic-bezier(0.2, 0.75, 0.25, 1);
  --transition-ui:
    background-color var(--dur) var(--ease), border-color var(--dur) var(--ease),
    color var(--dur) var(--ease), box-shadow var(--dur) var(--ease), opacity var(--dur) var(--ease);

  /* 迁移别名（src/styles/** 切片清完即删） */
  --radius-control: var(--r-ctl);
  --radius-surface: var(--r-card);
}

/* ===== 浅色：默认 ===== */
:root,
:root[data-theme='light'] {
  color-scheme: light;
  --surface-0: #edf0f4; /* 窗口底，只在 3px 缝里露出 */
  --surface-1: #ffffff; /* 所有卡片 */
  --surface-2: #f4f6f9; /* 内嵌卡 */
  --surface-3: #e9edf2; /* 凹陷槽：分段轨道、进度槽、代码底 */
  --rail-surface: #e4e9ef; /* 左导航卡 */
  --chrome-surface: #fafbfd; /* 状态栏卡 */

  --text-primary: #1d2530;
  --text-secondary: #4d5867;
  --text-tertiary: #687382;

  --line: rgb(24 34 48 / 10%);
  --line-strong: rgb(24 34 48 / 19%);
  --line-focus: #a85108;
  --hover: rgb(28 38 52 / 6%);
  --active: rgb(28 38 52 / 10%);
  --scrim: rgb(16 23 32 / 32%);
  --specular: inset 0 1px 0 rgb(255 255 255 / 70%);

  --accent: #a85108;
  --accent-hover: #8d4104;
  --accent-ink: #934606;
  --on-accent: #ffffff;
  --accent-soft: color-mix(in srgb, var(--accent) 12%, transparent);
  --accent-softer: color-mix(in srgb, var(--accent) 6%, transparent);
  --selected: var(--accent-soft);

  --success: #247a45;
  --warning: #8a5a00;
  --danger: #b4232f;
  --success-soft: color-mix(in srgb, var(--success) 12%, transparent);
  --warning-soft: color-mix(in srgb, var(--warning) 13%, transparent);
  --danger-soft: color-mix(in srgb, var(--danger) 11%, transparent);

  --shadow-control: 0 1px 2px rgb(15 23 35 / 12%);
  --shadow-pop: 0 12px 32px rgb(15 23 35 / 18%), 0 2px 6px rgb(15 23 35 / 8%);
  --shadow-window: 0 24px 64px rgb(15 23 35 / 24%), 0 3px 10px rgb(15 23 35 / 10%);
  --shadow-drawer: -20px 0 60px rgb(15 23 35 / 14%);

  --chart-1: #2f5fc4;
  --chart-2: #0f766e;
  --chart-3: #a85108;
  --chart-4: #a93670;
}

/* ===== 深色 ===== */
:root[data-theme='dark'] {
  color-scheme: dark;
  --surface-0: #141a22;
  --surface-1: #1e2530;
  --surface-2: rgb(255 255 255 / 4%);
  --surface-3: rgb(255 255 255 / 7%);
  --rail-surface: #19202a;
  --chrome-surface: #171d26;

  --text-primary: #edf1f6;
  --text-secondary: #b3bdc9;
  --text-tertiary: #94a0b0;

  --line: rgb(255 255 255 / 9%);
  --line-strong: rgb(255 255 255 / 18%);
  --line-focus: #efba7d;
  --hover: rgb(255 255 255 / 6%);
  --active: rgb(255 255 255 / 10%);
  --scrim: rgb(0 0 0 / 55%);
  --specular: inset 0 1px 0 rgb(255 255 255 / 5%);

  --accent: #efba7d;
  --accent-hover: #f6cc9d;
  --accent-ink: #f2c18b;
  --on-accent: #36200c;
  --accent-soft: color-mix(in srgb, var(--accent) 13%, transparent);
  --accent-softer: color-mix(in srgb, var(--accent) 7%, transparent);
  --selected: var(--accent-soft);

  --success: #69d493;
  --warning: #efbf62;
  --danger: #ff858d;
  --success-soft: color-mix(in srgb, var(--success) 13%, transparent);
  --warning-soft: color-mix(in srgb, var(--warning) 13%, transparent);
  --danger-soft: color-mix(in srgb, var(--danger) 13%, transparent);

  --shadow-control: 0 1px 2px rgb(0 0 0 / 40%);
  --shadow-pop: 0 14px 36px rgb(0 0 0 / 55%), 0 2px 6px rgb(0 0 0 / 35%);
  --shadow-window: 0 26px 72px rgb(0 0 0 / 62%), 0 4px 12px rgb(0 0 0 / 42%);
  --shadow-drawer: -20px 0 60px rgb(0 0 0 / 40%);

  --chart-1: #9ab6ff;
  --chart-2: #75d5cb;
  --chart-3: #efba7d;
  --chart-4: #eca0c2;
}
```

**必须清理的旧令牌**：`--text-muted`、`--accent-strong`、`--track`、`--lg-sheen`、`--lg-inner`、`--lg-elev`、`--lg-bg`、`--hero-veil`、`--hero-veil-soft`、`--fluid-fallback`、`--cover-title-image`、`--cover-title-filter`、`--transition-panel`，连同 `src/styles/**` 切片里的引用一起删。`--glass-*` 本体按 §8 保留为开关令牌。

---

## 3. 字号系统（六档，无第七档）

| 档位      | 字号 / 行高 | 字重    | 用在哪                                                                  |
| --------- | ----------- | ------- | ----------------------------------------------------------------------- |
| `--fs-11` | 11 / 1.45   | 500     | 元信息：统计标签、时间、计数、状态栏、pill、chip、kbd、表头小字         |
| `--fs-12` | 12 / 1.5    | 400–500 | 控件与列表：全部按钮、输入框、下拉、列表项、标签文字、提示条、说明      |
| `--fs-13` | 13 / 1.5    | 500–600 | 面板与卡片标题（600）、对话正文、编辑器（等宽 13/1.7）、次级正文（400） |
| `--fs-14` | 14 / 1.75   | 400     | 阅读区正文（受字号偏好控制，14–20）                                     |
| `--fs-18` | 18 / 1.35   | 600     | 笔记标题输入框（唯一）                                                  |
| `--fs-22` | 22 / 1.3    | 600     | 空态 / 路由占位页的大标题（极少用）                                     |

**规则**

- 字重只用 **400 / 500 / 600**；不再用 450 / 550 / 650。
- 不加 `letter-spacing`（分组眉标也写 0）；中文界面不做 `text-transform: uppercase`。
- 所有数字（统计、计数、行号、时间、指标、进度百分比）加 `font-variant-numeric: tabular-nums lining-nums`。
- 正文段落行高 1.75；控件与列表 1.5；标题 1.35–1.5。
- 层级靠**字号 + 字重 + 颜色**拉开，不靠下划线、色块、大写或字距。
- 具体落点：面板标题 13/600 `--text-primary`；卡片/区块标题 12/600；按钮 12/500；列表项 12/400（选中 12/500 `--accent-ink`）；元信息 11/500 `--text-tertiary`；编辑器 13 等宽；阅读正文 14。

---

## 4. 卡片栅格与壳层

```
窗口 surface-0（四周 3px 露出）
┌ 36px 顶栏卡 ────────────────────────────────────────────────────────────────┐
└──────────────────────────────────────────────────────────────────────────────┘
 3px
┌52┐ ┌─ 知识库卡 244 ─┐ ┌──────────── 编辑卡 1fr ────────────┐ ┌─ 审核台卡 316 ─┐
│导│ │                 │ │  工具栏 40px（含两枚折叠按钮）       │ │                │
│航│ │                 │ │  ────────────────────────────────  │ │                │
│卡│ │                 │ │  编辑 / 覆盖 / 基线 / 发布 …        │ │                │
└──┘ └─────────────────┘ └────────────────────────────────────┘ └────────────────┘
 3px
┌ 28px 状态栏卡 ───────────────────────────────────────────────────────────────┐
└──────────────────────────────────────────────────────────────────────────────┘
所有卡片间距 = 3px；卡片 12px 圆角；卡片内边距 12px；内嵌卡 10px 圆角 + 10px 内边距
```

```css
html,
body,
#root {
  height: 100%;
  margin: 0;
}

body {
  background: var(--surface-0);
  color: var(--text-primary);
  font-family: var(--font-sans);
  font-size: var(--fs-13);
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}

[hidden] {
  display: none !important;
}

/* ---------- 壳：三行卡片 ---------- */
.app-shell {
  display: grid;
  grid-template-rows: var(--titlebar-h) minmax(0, 1fr) var(--statusbar-h);
  gap: var(--gap);
  height: 100%;
  padding: var(--gap);
  background: var(--surface-0);
}

/* 顶栏卡：36px，无底线、不显示应用名；左侧让位交通灯（macOS 75px，其余平台 12px） */
.app-titlebar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 0 8px 0 var(--titlebar-lead);
  background: var(--surface-1);
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  box-shadow: var(--specular);
  user-select: none;
}

.app-body {
  display: grid;
  grid-template-columns: var(--railnav-w) minmax(0, 1fr);
  gap: var(--gap);
  min-height: 0;
}

/* macOS 交通灯对齐：窗口走 Overlay 标题栏，交通灯由系统绘制（网页碰不到，禁止画假灯） */
:root {
  --titlebar-lead: 12px; /* 非 macOS：没有交通灯，品牌按 12px 对齐 */
}

:root[data-os='mac'] {
  --titlebar-lead: 75px; /* 窗口坐标 78px − 壳层缝 3px */
}

/* 交通灯几何（窗口坐标）：壳层缝 3 + 卡高 36 → 卡中线 y=21；
   trafficLightPosition {x:18, y:23} → 实测按钮上边缘 15、圆心 21（macOS 会叠加约 8pt 系统内边距，
   故配置值比目标落点大 8；x 无偏移）。整行只允许这一条中线。 */

/* 左侧导航卡 52px */
.left-nav {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px 0;
  background: var(--rail-surface);
  border: 1px solid var(--line);
  border-radius: var(--r-card);
}

/* 三栏：两翼显隐只换列模板，不留空条 */
.workspace {
  display: grid;
  grid-template-columns: var(--sidebar-w) minmax(0, 1fr) var(--railpanel-w);
  gap: var(--gap);
  min-width: 0;
  min-height: 0;
}

.workspace--list-hidden {
  grid-template-columns: minmax(0, 1fr) var(--railpanel-w);
}

.workspace--rail-hidden {
  grid-template-columns: var(--sidebar-w) minmax(0, 1fr);
}

.workspace--list-hidden.workspace--rail-hidden {
  grid-template-columns: minmax(0, 1fr);
}

/* 一级卡片：统一配方，无外投影 */
.sidebar,
.editor,
.rail {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--surface-1);
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  box-shadow: var(--specular);
}

/* 状态栏卡 28px */
.app-statusbar {
  display: flex;
  align-items: center;
  gap: 10px;
  height: var(--statusbar-h);
  padding: 0 12px;
  overflow: hidden;
  background: var(--chrome-surface);
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  color: var(--text-tertiary);
  font-size: var(--fs-11);
  font-weight: 500;
  white-space: nowrap;
}

@media (max-width: 1180px) {
  .workspace {
    --sidebar-w: 216px;
    --railpanel-w: 296px;
  }
}
```

**壳层要点**

- 状态栏从 `WorkspaceView` 提到 `App.tsx`，作为 `.app-shell` 的第三个子元素（工作台与对话共用同一张状态栏卡）；`.workspace` 不再包含 footer，`grid-template-rows` 只剩一行。
- 标题栏卡：**不显示应用名**，左侧留 `var(--titlebar-lead)`（macOS 75px，其余平台 12px）给交通灯 + 拖拽区（`data-testid="titlebar-drag"` 与 `data-drag-region` 保留）；右侧依次放 28×28 图标按钮「左栏 / 右栏 / 主题 / 最近任务 / 命令面板」，间距 4px；命令面板按钮固定最右，与 ⌘K 打开同一个面板（仅在含命令面板的路由出现）；**设置不在顶栏**，改为导航卡底部（左下角）的图标按钮 + 向右展开的占位浮层；左栏按钮在工作台折叠知识库卡、在对话视图折叠整列对话历史；`status` 文案挪到状态栏最右或删除，**不进拖拽区**。
- 左导航卡内容顺序：顶部 32×32 品牌块（`--accent` 底、`--on-accent` 图形、圆角 9）→ 4px → 导航项（36×36、圆角 9）→ 弹簧 →（不放任何假按钮）。导航项：默认透明底 + `--text-secondary` 图标；hover `--hover` 底 + `--text-primary`；当前项 `--accent-soft` 底 + `--accent-ink` 图标（`aria-current="page"`）；禁用 `opacity: .4`。
- 折叠交互（替代 ADR 0016 的 44px 图标条）：`WorkspaceView` 的根节点按状态加 `workspace--list-hidden` / `workspace--rail-hidden`；`<aside>` 加 `hidden={collapsed}`（保持挂载，不卸载）。两枚折叠按钮放进编辑卡工具栏最左、最右，见 §6.5。

---

## 5. 卡片规范

### 5.1 一级卡片（面板级）

- 配方：`background: var(--surface-1); border: 1px solid var(--line); border-radius: var(--r-card); box-shadow: var(--specular); overflow: hidden`。**没有外投影**。
- 卡片头 36px：`display: flex; align-items: center; gap: 6px; height: 36px; padding: 0 8px 0 12px; flex: none`。标题 13/600 占满；右侧最多一个主动作 + 一个 28px 图标按钮；计数用 pill（高 16、`padding: 0 6px`、圆角 999、底 `--surface-3`、字 11/500 `--text-tertiary`，选中态里换 `--accent-soft` 底 + `--accent-ink`）。
- 卡片体 `padding: 0 12px 12px`；滚动体 `padding: 6px 8px 12px; overflow: auto; flex: 1; min-height: 0`。
- 卡内分区用 `border-top: 1px solid var(--line)` 细线分隔，分隔线只在相邻区块之间画，不重复画头底双线。

### 5.2 内嵌卡（区块级，第二层，也是最后一层）

- 统一配方：`padding: var(--inner-pad) var(--card-pad); background: var(--surface-2); border: 1px solid var(--line); border-radius: var(--r-inner)`；相邻内嵌卡间距 6px（由各组件自有类名实现，不再提供通用 `.inner-card`）。
- 用来承载：知识库统计小卡、拖放区（虚线特例）、待审核条目、差异面板、覆盖报告、保真基线、发布条、阅读区里的反链条目、大纲组、对话引用卡、任务浮层里的条目。
- 内嵌卡里的标题 12/600，说明 11 `--text-tertiary`，内部行距 4–6。

### 5.3 什么不是卡

- **列表行**（笔记行、大纲行、会话行、任务日志行、设置行）不加边框、不做卡片：整行 hover `--hover` 底，选中 `--accent-soft` 底 + `--accent-ink` 字（500），圆角 7，高 30，`padding: 0 8px`。
- **工具条**（笔记头条两行）不是独立卡片，是卡片内的 32–40px 细条，用 `border-bottom: 1px solid var(--line)` 与下文分隔。
- 禁止：卡中卡中卡；给每个按钮/标签套小卡片；给空态外面再包一层卡片。

### 5.4 卡片化清单（按界面逐块对照）

| 界面区块                           | 改成                                         | 内部结构                                                                                                          |
| ---------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 顶栏                               | 36px 顶栏卡                                  | 品牌（左）· 主题/任务 28px 图标按钮（右）                                                                         |
| 左导航                             | 52px 导航卡（`--rail-surface`）              | 品牌块 + 3 枚 36×36 导航项                                                                                        |
| 知识库                             | 244px 卡片                                   | 头 36（标题 13/600 + `新建` soft 按钮 28）→ 搜索框 28 → 4 格统计小卡 → 标签 chip 行 → 笔记行列表 → 问题提示内嵌卡 |
| 编辑区                             | 1fr 卡片                                     | 笔记头条 72（主行 40 + 状态次行 32）→ 覆盖报告/保真基线（内嵌卡，gap 6）→ 编辑器（填满剩余）                      |
| 审核台                             | 316px 卡片                                   | 头 36（标题 + 计数 pill）→ 分段页签（28 高，占满宽）→ 滚动体（拖放区虚线内嵌卡 / 待审核条目内嵌卡 / 阅读区）      |
| 状态栏                             | 28px 卡片（`--chrome-surface`）              | 左：篇数 · 保存状态（带圆点）· 备注；右：本地 Markdown · 版本等 meta                                              |
| 任务浮层 / 命令面板 / 灯箱 / Toast | 浮层卡（`--shadow-pop` / `--shadow-window`） | 见 §7                                                                                                             |

---

## 6. 按钮与控件（全部 28px）

### 6.1 尺寸与统一规则

- **所有可点击控件的盒高 = 28px**：文字按钮、图标按钮、输入框、下拉、分段控件整体、开关行。窄容器放不下就**换行**，不缩尺寸。
- 文字按钮：`height: 28px; padding: 0 10px; border-radius: var(--r-ctl); font-size: var(--fs-12); font-weight: 500; gap: 5px; white-space: nowrap`。带图标时图标 16px。
- 图标按钮：`28×28; border-radius: var(--r-ctl)`，图标 16px（顶栏/工具栏）或 18px（左导航 36×36 内）。
- 相邻控件间距 6px；按钮组内 4px；带 16px 高的竖分隔线（`1px × 16px --line`）时分隔线两侧各 4px。

### 6.2 按钮五型（每型一个答案）

| 型     | 类                | 配方                                                                                                          | 用在哪                                                                        |
| ------ | ----------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 主操作 | `.button--accent` | 底 `--accent`，字 `--on-accent` 600，无边框；hover `--accent-hover`                                           | 每屏最多一枚：打开笔记时的「保存」、空态里的「新建笔记」                      |
| 软操作 | `.button--soft`   | 底 `--accent-soft`，字 `--accent-ink` 600，无边框；hover `color-mix(in srgb, var(--accent) 20%, transparent)` | 常驻的次级正动作：知识库头部「新建」、空态次要动作、重试                      |
| 默认   | `.button`         | 底 `--surface-1`，1px `--line`，字 `--text-primary`；hover 边 `--line-strong` + 底 `--hover`                  | 通用按钮：撤回、取消、另存副本、强制覆盖                                      |
| 幽灵   | `.button--ghost`  | 透明无边框，字/图标 `--text-secondary`；hover `--hover` 底 + `--text-primary`                                 | 图标按钮默认态、删除按钮默认态（hover 变 `--danger` 字 + `--danger-soft` 底） |
| 危险   | `.button--danger` | 底 `--danger`，字 `#fff`（深色 `#2a0c0e`）600，无边框                                                         | 仅确认删除/强制覆盖这一类最终确认                                             |

- 禁用：`opacity: .45`，不换色，`cursor: not-allowed`。按下：底色过渡到 `--active`，**不做位移动画、不加投影**。
- 删除 `.button--chip` / `.button--chip-active`；一切「带边框的小圆角按钮」都收敛到上表或 §6.3 / §6.4 的分段与 chip。

### 6.3 分段控件（seg）

```css
.seg {
  display: inline-flex;
  gap: 2px;
  height: 28px;
  padding: 2px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface-3);
}
.seg > button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 9px;
  border-radius: 6px;
  color: var(--text-secondary);
  font-size: var(--fs-12);
  font-weight: 500;
  white-space: nowrap;
}
.seg > button[aria-pressed='true'] {
  background: var(--surface-1);
  color: var(--text-primary);
  font-weight: 600;
  box-shadow: var(--shadow-control);
}
```

三处落地：**视图切换**（编辑 / 分栏 / 阅读）、**结论检验**（支持 / 证伪 / 待验证，选中段文字分别用 `--success` / `--danger` / `--warning`，底色仍是 `--surface-1`）、**审核台页签**（待审核 / 阅读预览，`flex: 1` 占满宽，计数 pill 15×16）。

### 6.4 输入框、搜索框、下拉、chip、pill、tag

| 件                     | 规格                                                                                                                                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 输入框 / 搜索框 / 下拉 | 高 28、`padding: 0 8px`、圆角 7、1px `--line`、底 `--surface-1`、字 12。hover 边 `--line-strong`；focus 边 `--accent` + `box-shadow: 0 0 0 2px var(--accent-softer)`；占位符 `--text-tertiary`。搜索框左侧 15px 放大镜图标，`padding-left: 26px` |
| 笔记标题输入           | 无边框无底色，`height: 32px; font-size: var(--fs-18); font-weight: 600; padding: 0 6px; margin-left: -6px; border-radius: var(--r-ctl)`；hover 出 `--hover` 底；focus 出 `1px solid var(--line)` 与 `--surface-1` 底；不在常态画框               |
| 筛选 chip（可点）      | 高 22、`padding: 0 8px`、圆角 999、1px `--line`、底 `--surface-1`、字 11/500 `--text-secondary`；选中：无边框、`--accent-soft` 底 + `--accent-ink` 600                                                                                           |
| 状态 pill（不可点）    | 高 18、`padding: 0 6px`、圆角 999、字 11/500、软底 + 同色字（ok / warn / err / accent / muted 五型）                                                                                                                                             |
| 标签 tag               | 高 20、`padding: 0 6px`、圆角 999、`--accent` 主色底 + `--on-accent` 反色字、字号 0.67em、整体 `opacity: 0.6`（悬停 `--accent-hover` 且 `opacity: 0.85`），避免正文标签突兀                                                                      |
| kbd                    | 高 18、`padding: 0 5px`、圆角 4、1px `--line`、底 `--surface-2`、字 11 `--text-tertiary`                                                                                                                                                         |
| 开关                   | 32×18、圆点 14、底 `--line-strong` / 开 `--accent`                                                                                                                                                                                               |

**CL-163 新增控件约定**

- 助手上下文选择条（`.assistant-context`）：仅写作面板使用，位于操作区上方，保持提示词下拉、技能下拉、回忆按钮与「管理资料库」文字按钮；回忆点击后打开绝对定位浮窗（`.assistant-context__memory-pop`）向下展开，点击外部或 Esc 关闭。问答界面不再使用该条，改为底栏固定 `.skill-picker`（28px 无边框幽灵胶囊「技能」按钮，`command` 图标 + 下拉三角，当前有选中时 `--accent-soft` 底 `--accent-ink` 字；点击在输入区上方 `bottom: calc(100% + 10px)` 展开 `role=listbox` 多选面板 `.skill-picker__menu`（条目点击选中后立即自动收起，再次打开可继续叠加，触发器显示已选数量，点击空白或 Esc 也收起，底部「不使用技能」清空并收起）：宽 400、`max-height: min(460px, 62vh)` 内滚、`--pop-bg` + `--line-strong` + `--shadow-pop` + `--r-card` + `pop-in`，条目单行高 34、11px 字号、`padding: 4px 7px`、hover `--hover`、当前项 `--accent-soft` 底）。技能条目统一样式：左侧 22×22 圆角 6 图标块（`.skill-picker__icon`，浅/深主题各一套 `.skill-tone-0..7` 高对比色，图标与技能名同色，技能名 11px/600 不换行）→ 技能名 →「内置」徽标（`--accent-soft` 底 + `--accent-ink` 字 + 主色 28% 混边，9px，标注只读内置）→ 说明（同行 `flex:1`、10px `--text-tertiary`、单行、右侧 14px 渐隐；超出宽度时由 `data-scroll=true` 标记，悬停或键盘聚焦后 14s 匀速横向循环滚动完整展示，`prefers-reduced-motion` 下改为可横向滚动，`title` 保留全文）→ 当前项 16px 主色圆形对勾（`.skill-picker__check`）；「不使用技能」用中性图标与次要文字色。选中技能在输入框内以行内 token（`.chat-composer__skill-token`，`contenteditable=false`，图标 14px + 名称，`display:inline-flex; align-items:center; gap:3px; max-width:200px; margin:0 2px; white-space:nowrap; vertical-align:-2px`，颜色沿用 `.skill-tone-N` 的 `--skill-tone`，无底色无边框、不改变字重）直接嵌在文字流中，与普通文字一起自然换行；光标紧邻 token 时 Backspace/Delete 按一个字符删除整个 token，无 × 按钮；WebKit 下点击 token 或其后空白若选区落入不可编辑 token 内部，mouseUp 按点击位置、keyDown/saveSelection 兜底把光标移到 token 前/后，避免选区停在 token 内无法继续输入（CL-370）；CL-371 修订：插入技能时若 token 前有文字/技能自动补一个空格、后侧无空白时始终补一个空格，光标放进 token 后空格文本节点的合法偏移（前/后定位均落相邻空格文本节点，WebKit 才有可见光标）；正文序列化忽略 token 及两侧排版空格，删除 token 时同步收掉自动空格（叠放技能删其一保留一个空格）；输入框为 `contenteditable`（`.chat-composer__input`，`white-space:pre-wrap; overflow-wrap:anywhere; overflow-y:auto`），空态用 `data-empty=true` + `::after` 显示 `data-placeholder` 并隐藏空 `<br>`，Shift+Enter 插入 `<br>`（末尾补 `data-editor-fill` 占位 `<br>`，读取正文时忽略），粘贴仅取纯文本；斜杠 `/` 菜单选中技能后立即自动收起，再次输入 `/` 可叠加多个技能，点击菜单/输入框以外空白处或 Esc 也收起，两个技能浮窗互斥不叠出；发送后清空输入区选择并随消息以 `.chat-message__skill`（真正行内文本流 `display:inline`、继承正常字重、`--accent-ink` 主色无底色，前置 13px 图标 `.chat-message__skill-icon` 行内对齐，与问题正文同一行自然衔接）内联渲染在用户消息正文前，多技能依次排列。技能选择器样式单独放 `src/styles/features/skill-picker.css`（追加在 app.css 末尾）。
- 设置里的 `.md` 导入按钮（`.md-import__button`）使用透明底 + 1px 圆角边框，不使用填充背景；悬停仅加深边框与文字。
- 结论分段按钮（`.verdict-row .seg`）外框高 28、`padding: 1px`，内部按钮高 24，确保选中态背景与外框上下对称居中。
- 结论记录（`.verdict-bar` / `.verdict-review`）：`支持 / 证伪 / 待验证` 保持分段胶囊按钮外观；结论检验提示不占常驻行——仅在「待验证」或「证伪」且尚未记录理由/证据时，于分段右侧显示 `⚠` 图标按钮（`.verdict-advisory-trigger`，`--warning` 色、hover `--warning-soft` 底），点开 `--surface-1` 浮窗（`.verdict-advisory`）展示整句；「结论记录」改为同款描边触发按钮（与第一排状态/分段一致：`--surface-1` 底、1px `--line` 边）锚定浮窗（`.popover--verdict`，宽 `min(360px, calc(100vw - 16px))`），浮窗内承载理由/证据输入与保存状态，保存后保持打开并显示记录时间，切换笔记自动收起；理由/证据输入占满一行，保存状态与错误用 11px 辅助文字；理由占位随判定变化（待验证「为什么仍待验证？」/ 证伪「反例、矛盾点或为何不再可信？」/ 支持「为什么支持该笔记的主张？」）。左侧「待验证」筛选为处理队列：行内 meta 追加未记录理由 / 已记录理由 / 理由已过期与等待天数（仍保持 30px 单行行高），其他筛选保持原 meta。证据输入框下方实时列出已识别证据条目（`.verdict-evidence`，11px、`--surface-2` 圆角条、`--accent-ink` 类别徽标，列表最高 132px 内滚）：笔记与链接为可点按钮（hover `--hover`，点击回跳/外开并收起浮窗），页码右侧附 `p.N` 定位，引文与说明静态展示。 配置模型后浮窗底部显示 AI 建议草稿区（`.verdict-ai`，上方 1px `--line` 分隔）：按钮「AI 建议草稿」+ 11px 提示「只生成草稿，不会自动写入或保存」；生成中按钮禁用显示「生成建议中…」；失败用 `error-banner` 且不覆盖输入；预览卡 `.verdict-ai__card` 为 `--surface-2` 圆角卡（`--accent-ink` 建议判定、`--text-secondary` 理由、`--text-tertiary` 证据列表最高 88px 内滚），底部「填入草稿」主按钮 +「放弃」幽灵按钮，填完仍由用户点「保存结论记录」，不自动保存。 结论记录浮窗底部另带 `<details>`「历史时间线（N）」（`.verdict-history`，上方 1px `--line` 分隔）：标题行 11px `--text-tertiary`，展开后倒序列表（`.verdict-history__list`，最高 180px 内滚）每项为 `--surface-2` 圆角条，头部判定徽标（三态色）+ `--text-tertiary` 时间，摘要 11px `--text-secondary`，理由与「证据 N 条 · 句级标注 N 处」meta 用 11px `--text-tertiary`。次行动作组大纲按钮前放「句级标注 · N」描边触发按钮（`.sentence-panel-toggle`，与结论记录同款 28px 风格，避免主行在 1280px 宽度折行）及浮窗（`.popover--sentence` / `.sentence-panel`，宽 `min(380px, calc(100vw - 16px))`）：顶部「标注选中文本」按钮与提示，草稿卡 `.sentence-panel__draft` 含引文（`.sentence-panel__quote`，左侧 2px `--line-strong` 竖线、11px `--text-secondary`）、三态按钮（`.sentence-panel__verdict`，`aria-pressed=true` 用 `--accent` 边 + `--accent-ink` 字）与理由输入框、保存/取消按钮；下方列表 `.sentence-panel__list`（最高 220px 内滚）每项 `.sentence-panel__item` 为 `--surface-2` 圆角条，引文 + 状态徽标（`.sentence-panel__badge`，支持/证伪分别用 `--success` / `--danger` 描边与字色）、理由（11px `--text-tertiary`）与底部「定位 / 删除」小按钮；失效标注显示 `.sentence-panel__stale`（`--warning`）并禁用定位。
- 设置资料库列表（`.settings-list*`）：提示词/技能条目为单行标题 + 操作按钮，回忆条目为短摘要 + 删除；内置技能「只读」改为紧贴名称的内联标签，说明两行截断，默认只显示前 3 个内置技能并可展开全部；新建/编辑表单仅点击「新建 / 编辑 / 导入」后展开（CL-428）。问候预览内联放在「您的名字与问候语」输入项下方（`.settings-profile-preview`），不再是独立卡片；预览统一为排版即时预览同款 `--surface-2` 圆角底框（下方 CL-430）。
- 设置弹窗（CL-428 当前事实）：居中模态 `min(900px,100%)`，高度随内容自适应且 `min-height: min(520px,100vh-48px); max-height: min(720px,100vh-48px)`（系统与维护等内容较少的页不再留底部大块空白），无关闭按钮（Esc 分层清搜索→关闭、外点关闭、未保存确认 `SettingsLeaveConfirm`），焦点陷阱只含可见可聚焦元素、关闭还原焦点；顶栏 `.settings-topbar` 为 28px 主色图标块 +「设置」标题 + 搜索框（`⌘/Ctrl+K`、`/`，combobox、结果按 6 分区页签分组、方向键/回车、锚点高亮 1.8 秒，所有设置项常驻展开、不存在折叠展开状态）；下方 6 个一级分区页签 `.settings-primary-tabs`（`settings-tab-*`，高 32px，选中 `accent-soft`/`accent-ink`，未保存圆点，中文/繁体/英文 900px 内均完整不横向溢出；旧 `.settings-tabs` 仅指 `SettingsTabs` 内页签）：通用（语言与个人资料 / 外观与配色 / 笔记与编辑）、模型与问答（模型与凭据 / 任务与翻译 / 回答与生成）、知识与导入（知识库与检索 / 导入与解析）、图像与语音（图像生成 / 语音合成与识别）、助手与技能（提示词 / 技能）、系统与维护（诊断与维护）。当前页签内小节为 `section.settings-section`（`settings-section-*` / `settings-panel-*`），非通用页保留 `SettingsPageHeader`（26px 图标 + 14px/600 标题 + 12px 用途 + 生效/未保存徽标）；全局所有设置卡片（含 `SettingsCard`）扁平无边框、无底色、无内边距（液态玻璃下也不加边、阴影与磨砂），内容靠标题与 14–16px 间距分层。通用页隐藏小节头并排成三列独立堆叠（每列一个小节：语言与资料 / 外观与配色 / 笔记与编辑，列内自然后续不按行拉伸留白），首行固定「界面语言 / 主题与材质 / 默认视图」三个胶囊分段按钮，后续「名字与问候语 / 配色 / 排版」「问候语预览 / 配色预览 / 即时预览」；主色与辅助色使用配色下拉 `SettingsColorSelect`（触发器与选项均显示 14px 色点 + 颜色名称，combobox/listbox 语义，支持方向键、Esc 与点击外部关闭）。模型与问答在 `.settings-config-group` 内三列并排（模型服务 / 任务模型与翻译 / 回答与生成各占一列，共用分区保存栏；模型服务与任务模型表单为单列，回答与生成卡「对话模式」通栏、温度 / 最大输出 tokens / 回答召回条数 / 相似度阈值四个数值项按 2×2 两列排列，高级回答参数保持单列，分段控件拉满列宽；模型下拉成功获取后不展示可用模型长列表，只保留短状态「已发现 N 个模型」）；图像与语音的配置小节在 `.settings-config-group` 内按小节分两列成组堆叠（图像生成 / 语音合成与识别各占一列）；知识与导入采用分区内三列网格（RAG 引擎 / 检索偏好 / 索引状态首行三列，高级索引参数通栏且四组字段改 CSS Grid 2×2 两列排布、字段集去外边距，导入解析跨两列 + 官方模式一列，解析卡内置引擎下拉与提示并排、非内置时引擎/路径与档位/OCR 两列铺满）；助手与技能采用主从双栏（提示词库为主列 `1.6fr`、技能库为从列 `1fr`，技能列表单独列、列表项可折行；已移除与提示词库卡片重复的介绍卡，作用域分段直接放在提示词库/回忆卡片内）；系统与维护的「健康与更新」页采用两列并排（左列体检总览 + 修复与导出操作，右列系统状态；`SettingsTabs` 与更新面板通栏），窄屏 ≤760px 自动回落单列。全部页面取消折叠：`SettingsCard` 常驻展示标题/说明/生效徽标，模型/图像/语音/转写 Key、任务路由、高级索引参数、高级回答参数、回忆与技能说明、系统运行环境/隐私统计/模块清单均直接可见，不存在 `SettingsFold`、`<details>` 或 `.settings-advanced`；配置类分区（模型与问答、知识与导入、图像与语音）共用一条粘性保存栏 `.settings-config-group > .settings-savebar`（按钮 `settings-config-save`「保存设置」，保存 `config.toml` 并同步任务模型路由），不再按小节重复；保存栏只跟随配置小节容器，滚动到回答与生成等后续小节时不覆盖其自身保存栏。保存栏保持粘性但仅在未保存更改、保存中、保存提示或错误时出现（无改动不占版面），停在底部并以顶部分隔线+底色停靠展示；保存成功后「已保存」与结果文案约 2.8 秒自动收起；有未保存更改时提供「放弃更改」（配置页恢复基线草稿、清空错误与提示），回答与生成 / 系统提示词的「恢复推荐默认」移出保存栏、常驻面板内。保存栏状态说明单行省略并带 `title`；卡片标题行不再重复未保存徽标（未保存状态由页签圆点、小节头与保存栏承载）。一级页签支持 ←/→/Home/End 切换并保持焦点，英文（`html[lang='en']`）单独收紧页签横向内边距与图标间距，保证 6 个分区在 900px 弹窗内无横向滚动，搜索框空查询显示 `⌘K` 提示；「回答与生成」去掉卡片内重复标题/说明，只保留小节头；模型路由仅在显式覆盖时显示「当前生效」；系统状态仅保留体检总览未覆盖的路径/隐私/模块，并在服务异常或索引漂移/未知时补充明细；回收站清空按钮位于说明与回收站列表之后的危险操作区。模型页可用模型状态只在模型下拉下方展示一次，成功获取后仅显示「已发现 N 个模型」短状态，不再列出可用模型长文本。无左侧栏、无 13 个二级页面、无「当前状态」只读条/状态折叠、无大页头与页脚；加载错误只由分区首个配置小节展示，保存错误与结果由分区共享保存栏展示，Key 状态在模型与翻译小节间同步；搜索索引用 13 页 id 与锚点，深链与草稿/确认/滚动定位语义保留。样式拆分：`settings.css`（弹窗与面板基础，423 行）、`settings-page.css`（顶栏/一级页签/小节/确认层，292 行；英文收紧一级页签内边距与图标间距以在 900px 弹窗内一屏排下 6 个分区）、`settings-layout.css`（通用三列 / 模型问答三列 / 配置组两列与共享保存栏 / 知识三列 / 参数两列网格 / 助手主从双栏 / 诊断两列 / 配色下拉 / ≤1100 宽与 ≤700 高紧凑布局 / ≤760 单列回落，497 行）、`settings-nav.css`（内页签、胶囊分段、开关、保存栏与 `⌘K` 提示等，279 行）、`assistant-settings.css`（提示词/技能列表、内联标签、两行截断、个人资料与变量预览，389 行）、`settings-diagnostics.css`（诊断分组与回收站危险操作区，291 行）、`settings-search.css`（搜索浮层，101 行），均 ≤600 行并登记在 `docs/baselines/css-lines.json`。设置交互补充（CL-429）：生成参数与系统提示词拆分独立草稿并各带「放弃更改」，AI 页合并为一条保存栏（配置改动时按钮为「保存设置」，仅改生成参数时为「保存生成参数」），变量预览跟随草稿并标明模板来源，提示词/技能未保存切换先确认、删除两段式，数字输入保留字符串草稿并显示范围提示、失焦钳制，分段/页内页签/语言/作用域支持 ←/→/Home/End 与漫游 tabindex，≤1100 宽/≤700 高紧凑间距保证 1024×680 英文通用页一屏完整显示，粘性保存栏底部留 64px 滚动留白。 设置预览统一（CL-430）：设置内全部预览性内容——问候预览 `.settings-profile-preview`、配色预览 `.settings-preview-bar`、排版即时预览 `.settings-editor-preview`、系统提示词变量预览 `.settings-variable-preview`——统一采用 `border: 0; border-radius: var(--r-ctl); background: var(--surface-2)` 的排版即时预览同款圆角底框；移除问候预览左侧主色竖条；紧凑模式外观预览条 gap 6→4、内边距 2px 8px，保持 1024×680 英文通用页一屏完整。

- 选择控件统一（CL-416）：2–4 个固定短选项的互斥选择统一用 `.seg.settings-segmented` 胶囊分段（保留 `radiogroup/radio` 语义与选中态阴影，含禁用态），长列表/动态/技术选项统一用 `.input--select` 下拉；开/关仍用 `.settings-switch` 开关行（含笔记页行号）；颜色保留带色点色块；动作按钮与页签不转选择控件。主题、默认视图、导入模式、翻译方式均改为胶囊分段（翻译方式在下方显示当前选项说明，AI 不可用时始终显示原因）；图像生成数量 1–4 改为下拉；其余连续数值保持数字输入。
- 设置卡片内容定稿（CL-425 修订）：图像生成与语音（朗读/转写）的 API Key 收进独立卡片（标题 + 说明 + `.settings-badge` + 状态 + 密码框 + 统一「保存 Key / 清除 Key」按钮），不再裸露在卡片外；模型服务提供商下拉按本地服务 / 在线 API / 自定义分组，模型地址、默认模型与路由保存后即时生效（不再提示重启）；任务模型与翻译分离生效语义（路由保存后生效、翻译改动即保存）；知识库高级索引参数常驻展开并按切块 / 嵌入与重排 / 检索与上下文 / 安全与隐私分组（字段两列流动），布尔项使用 `.settings-switch` 开关行；文档导入在引擎为内置时隐藏 MinerU 本地字段，官方 API Key 与上传授权仅在官方模式显示，「检测 MinerU」位于解析卡；目标语言显示名随三语本地化（存储值不变）；「恢复推荐默认」只回填表单、需点保存栏保存。提示词列表标题用「提示词库（N 条）」，作用域切换为「笔记与写作 / 知识库问答」，回忆与技能的长说明直接显示在卡片说明下方；数据维护卡标题「数据维护」下分「对话历史记录 / 首次使用引导」，更新「启动时检查更新」为开关行 + 一行说明。

### 6.5 折叠按钮（本次修订重点）

- 位置：**编辑卡工具栏的最左端和最右端，各一枚 28×28 图标按钮**（左 = 知识库显隐，右 = 审核台显隐）。它们属于编辑卡，永远可见、永远可点，不随面板隐藏而消失。
- 图标：左按钮用「面板-左」线性图标（矩形里一道竖线 + 左半实底表示开 / 空心表示关），右按钮镜像；**不要用 `‹ ›` 字符**。
- 状态：面板显示时 `aria-pressed="true"`（`--accent-soft` 底 + `--accent-ink` 图标）；隐藏时 `aria-pressed="false"`（默认幽灵态）。可访问名：`收起知识库` / `展开知识库`、`收起阅读与审核` / `展开阅读与审核`（随状态切换，`title` 同步）。
- 面板内**不再放收起按钮**：删除 `.sidebar-head` 里的 `‹` 按钮与 `.rail__head-actions` 里的 `›` 按钮；删除 `.sidebar--collapsed` / `.rail--collapsed` / `.rail__toggle` / `.panel-label` 竖排标签与对应 CSS。
- 收起后的表现：`<aside hidden>`，列模板去掉该列（§4），编辑器补齐空位；**不保留 44px 图标条、不留空白列、不留竖排字**。不做宽度过渡动画（直接显隐，避免网格抖动）；按钮状态切换用 140ms 底色过渡。
- 编辑卡笔记头条（`.note-header`）两行，`padding: 4px 8px 4px 12px`，`gap: 4px 6px`，放不下时 `flex-wrap: wrap` 折行，不缩控件、不出现横向滚动；头条内所有控件统一 28px 高：
  - 主行（40px）：`标题输入(flex:1)  [状态胶囊 28]  [编辑|分栏|阅读 seg 28]  [支持|证伪|待验证 seg 28]  [⚠ 20]  [结论记录 描边按钮 28 + 图标]  ……  [保存 primary 28]`；状态位（`.status-pill`）：草稿/已清洗是 28px 带描边与下拉箭头的下拉；已审核/已发布/已撤回是收紧的 20px 只读角标（12px 字号不变，`--accent-ink` 金色文字与 32% 同色描边、10% 同色底，无箭头）；结论检验的 ⚠ 独立挂在分段右侧（20px 图标按钮），不占分段宽度、点开浮层展示整句；「结论记录」固定文案 + `file-text` 图标，已记录只在文字后加 6px 圆点（`.verdict-record-dot`），不改文案宽度；
  - 次行（32px）：`[● RAG 未发布/已发布 pill 28]  [发布|撤回 默认 28]  ┃  [自动保存状态 .editor-meta]  [大纲 28]  ┃  [翻译]  [写作]  ┃  [⋯ 28]  [⏹ 朗读停止 28]  [删除 ghost 28]`；组间用 `toolbar__sep` 分隔，删除单独留在最后一组；大纲激活只染 `--accent-ink` 图标、不铺底色（整页只留「保存」一块实心强调色）；`.editor-meta` 只显示自动保存状态（自动保存中… / 自动保存失败 / 未保存 · 将自动保存 / 已保存），不再承载操作提示；
  - 操作提示（`onNotice`：未找到双链、阅读视图追加配图、写作接受结果等）走窗口底部居中的 toast（`.workspace-toast`，`--z-toast`，2.6 秒自动收起），不占工具栏与状态槽；
  - 「⋯」菜单（`.note-menu`，`Popover` 置顶浮层，宽 220px）：32px 菜单项（16px 图标 + 12px 文案，左图标右文字，hover `--hover`），分「面板」「语音」两组、组间 1px `--line` 分隔线：面板组 = 笔记设置（sliders 图标）、生成配图（image 图标）；语音组 = 语音转写（mic 图标）、朗读全文、朗读选中（speaker 图标，朗读中换 stop 图标与「停止朗读」）；「朗读选中」无选区时禁用并在 `title` 说明「先在正文中选中要朗读的文字」，不点击后再提示；朗读播放中「⋯」旁浮出停止按钮（`note-speak-stop`）。

### 6.6 左导航与顶栏控件

- 左导航项：36×36、圆角 9、18px 线性 SVG、无文字；三项顺序：工作台、对话、知识库（未开放时 `disabled`、`opacity: .4`）。
- 对话左栏：会话按「今天 / 昨天 / 本周 / 更早」分组，每组为可折叠块（标题行带数量与箭头），空组不渲染
- 导航卡左下角：设置 28×28 图标按钮（滑块图标），占位浮层向右展开
- 顶栏最右：命令面板 28×28 图标按钮（command 图标，`aria-label="命令面板"`，`title` 带 ⌘K 提示）
- 顶栏右侧：主题切换 28×28 图标按钮（太阳/月亮 SVG，`aria-label="切换主题"`，不再用「深色/浅色」文字按钮）+ 最近任务 28×28 图标按钮（带 14px 计数角标：`--accent` 底、`--on-accent` 字 10/600、圆角 999）。角标表示未读增量：打开浮层一次即清零，仅在新任务到达后重新出现；按钮图标与尺寸不变。

---

## 7. 组件细规

### 7.1 知识库卡（NoteList）

- 头 36：`知识库` 13/600 + 右侧 `＋ 新建`（`.button--soft`，28 高）。
- 搜索框 28 高；下方 6px。
- 统计：4 个等宽内嵌小卡（`grid-template-columns: repeat(4, 1fr); gap: 4px`），每格高 44、圆角 8、`--surface-2` 底 + `--line` 边；数字 13/600 `--text-primary` 等宽在上，标签 11/500 `--text-tertiary` 在下。`data-testid="stat-*"` 保留在数字或标签所在元素上。
- 标签 chip 行：高 22，`全部` + 标签，单行横向滚动；无标签不渲染。
- 笔记行：高 30、圆角 7、`padding: 0 8px`；左标题 12/400 单行省略，右 meta 11 `--text-tertiary` 等宽（状态 · 结论）；发布标记为标题行最右的 6px 圆点（已发布 `--success`，其余不显示）；选中行 `--accent-soft` 底 + 标题 `--accent-ink` 500。
- 行数 0：空态内嵌卡（虚线边 + 居中 13/500 提示 + 无按钮或一枚 soft 按钮）。
- 解析问题：`error-banner` 改为内嵌卡样式（`--danger-soft` 底 + `--danger` 字 12 + 1px `color-mix(danger 30%)` 边），不整宽红条。

### 7.2 编辑卡（Toolbar / Publish / Verdict / Coverage / Baseline / Editor）

- 工具栏 40px（§6.5）。工具栏下 `1px solid var(--line)`。
- 笔记头条次行 32px（`border-bottom: 1px solid var(--line)`）：RAG 状态 pill（`.publish-pill` 28 高、12px 字，圆点未发布 `--text-tertiary` / 已发布 `--success`，标题过长省略）；未发布时只显示「发布」、已发布时只显示「撤回」，二者互斥不并排；发布/撤回为 28px 默认描边按钮（不压成 24px，也不与「保存」抢实心强调色）；未审核禁用发布并在旁以 11px `--text-tertiary` 简短提示「需先审核通过才能发布」；进度/成功/错误行占满整行折到次行下方。
- 结论检验在主行内：`seg`（支持 / 证伪 / 待验证）+ 段外 20px ⚠ 触发按钮 +「结论记录」描边按钮（`file-text` 图标，已记录加 6px 圆点，点开浮窗填写记录）；不另设独立的 32px 结论检验条。
- 覆盖报告 / 保真基线：在编辑卡体内顶部，左右 12px、上 6px 的内嵌卡（`padding: 10px 12px`）；标题 12/600，结论用 pill（通过 `ok` / 不通过 `err` / 需确认 `warn`），指标行 11 等宽；动作按钮 28 高（`进入审核` 用默认或 accent，勾选行 12px）。
- 编辑器：**贴满编辑卡剩余区域**——无外边框、无独立圆角、无阴影；`flex: 1; min-height: 0; overflow: auto; background: transparent`。`cm-editor` 字体 `--font-mono` 13/1.7；行号 `--text-tertiary` 11–12 等宽、gutter 无底色无右竖线；当前行 `--hover`；选区 `--accent-soft`；光标 `--accent`；`.cm-content` `padding: 10px 14px`。聚焦不改变任何边框颜色。
- 冲突/删除确认横幅：卡片内嵌卡样式，`--warning-soft` / `--danger-soft` 底 + 同色 1px 边 + 字 12，按钮 28 高，放在工具栏下方，`margin: 6px 12px 0`。

### 7.3 审核台卡（ReviewRail）

- 头 36：`审核台` 13/600 + 计数 pill（仅在需要时）。
- 页签：占满宽的 seg（28 高，外面 `padding: 0 8px 6px`）；`待审核` / `阅读预览`，`aria-pressed`。
- 滚动体：`padding: 6px 8px 12px; display: flex; flex-direction: column; gap: 6px; overflow: auto; flex: 1; min-height: 0`。
- 待审核：拖放区为内嵌卡变体——`1px dashed var(--line-strong)`、圆角 10、`padding: 12px`、居中，标题 12/600、说明 11 `--text-tertiary`；over 时边 `--accent` + 底 `--accent-softer`。每条待审核记录一张内嵌卡（gap 6，padding 8 10），标题 12/600；选中项边框 `color-mix(in srgb, var(--accent) 45%, var(--line-strong))` + `--surface-1` 底；差异行 `--success-soft` / `--danger-soft` 底纹 + 等宽 12。
- 阅读预览：标题 15/600 → meta 行 11 `--text-tertiary`（字数、阅读时长、双链数）→ 工具图标按钮 28（A− / A+ / 黑体 / 标准）→ 大纲（行 28，选中 `--accent-soft`）→ 正文 14/1.75（栏宽即行宽）→ 反向链接内嵌卡（gap 6）。

### 7.4 对话视图（ChatView 三栏）

- 三张卡同一栅格：会话 240px 卡片 + 消息 1fr 卡片 + 引用 316px 卡片，gap 3（`--gap`）。
- 会话卡：头 36（`会话` 13/600 + `＋ 新建` soft 28）→ 会话行 30（同列表行规则）→ 底部操作行。
- 消息卡：头 36（会话名 13/600 左侧 + 最右「⋯」按钮 `.chat-header-menu__trigger` 28×28 幽灵图标，点击展开 `.chat-header-menu__pop`：宽 300、`top: calc(100% + 4px); right: 0` 主题化浮层 `--pop-bg` + `--line-strong` + `--shadow-pop` + `--r-card` + `pop-in`；内分三段：提示词 `role=listbox`（非原生 select，条目高 32、hover `--hover`、当前项 `--accent-soft` + `--accent-ink` + 对勾）、可展开「回忆 N 条」（条目来源徽标 + 文本；空态提示）、「管理资料库」入口；点击外部或 Esc 关闭）→ 消息流 `padding: 12px 16px`，内容最大宽 680 居中 → 输入区贴在卡底，取消 `border-top`：`.chat-composer` 为悬浮卡片（`margin: 8px 12px 10px`、`padding: 10px 12px 8px`、圆角 16、`--surface-2` 底、1px `--line`，focus-within 边 `--accent` + `0 0 0 3px var(--accent-softer)` 柔光环且底色保持 `--surface-2` 不跳变）；输入框内技能为行内 token `.chat-composer__skill-token`（`--skill-tone` 色相、无底色无边框、与文字同行并可 Backspace/Delete 删除，详见 CL-368 约定）；输入框为 `contenteditable`（`.chat-composer__input`，无边框透明底，默认 84 高、范围 56–320、`padding: 4px 6px`、13/1.6、`white-space:pre-wrap`）；底栏 `.chat-composer__actions` 左右分布：左侧 `.chat-composer__tools` 放固定 `.skill-picker`（规格见 §6.4），右侧 `.chat-composer__controls` 依次为模型选择器（32px 透明胶囊、菜单向上 `bottom: calc(100% + 8px)`；菜单 `.model-picker__menu` 宽 348、`max-height 380`、`padding 8`、`--pop-bg` + `--line-strong` + `--shadow-pop` + `--r-card` + `pop-in`；头部 `.model-picker__head` 左侧 26×26 主色软底立方图标 + 两行标题「选择模型（11px）/ 提供商（10px）」，右侧「重新检测 / 管理模型」24px 幽灵胶囊（10px 字 + `refresh` / `sliders` 图标）；选项 34px 高、11px 字号、左侧 20×20 立方图标块 + 模型名，当前项 `--accent-soft` 底 `--accent-ink` 字并带 16px 主色圆形对勾；路由/加载/错误提示为 10px `--surface-2` 圆角条，路由提示加 2px 主色左竖线）、麦克风图标按钮 32×32 与发送按钮（32×32、圆角 10、背景 `var(--accent)`、图标 `var(--on-accent)`、hover `var(--accent-hover)`、focus-visible 2px `var(--accent)` 描边，随主题主色变化；disabled 改中性 `--surface-3` 底 `--text-tertiary` 图标）；右下角拖拽手柄 `.chat-composer__resize` 16×16（斜纹 `currentcolor`、`opacity 0.55`，相对 `.chat-composer` 定位），指针拖动按 0.5 倍 `clientY` 位移调速，聚焦后 ↑/↓ 每次 8px，`role=separator` 带 `aria-valuemin/max/now`。语音错误浮窗 `.dictation-toast` 相对 `.chat-composer` 绝对定位在输入区上方（`left/right 12px; bottom: calc(100% + 8px)`，`--pop-bg` 底 + 危险色 35% 混边 + `--r-pill` + `--shadow-pop`，单行 `overflow:hidden`；内部 `.dictation-toast__track` 以 `dictation-marquee` 10s 横向滚动，`prefers-reduced-motion` 下静止左对齐）。
- 消息：用户 = 右对齐 `--accent-soft` 底、圆角 10（右下 4）、`padding: 8px 10px`、字 13；助手 = 无气泡、正文 13/1.6、上方作者行 11 `--text-tertiary`；回答底部「来源」后为圆形数字徽标，行内引用 `[n]` 渲染为同色圆形小徽标（浅色底 `#f9e9e6` / 字 `#a92a20`，深色底 `#3a1c1a` / 字 `#ff8f83`），点击互相定位并高亮右侧引用条目。
- 模型选择器位于输入区底栏右侧（麦克风左侧），单行 32 高透明胶囊，下拉向上展开并列出自动选项与自动发现模型，带「管理模型」入口；不允许手工输入模型名。
- 引用检查器卡：头 36 + 当前回答全部引用条目（内嵌卡，gap 6），激活项用 `--accent` 边框、soft 底与轻微光晕；无对应笔记的历史引用显示「历史文档，无对应笔记」。

### 7.5 浮层、命令面板、Toast、灯箱

- 通用浮层（任务浮层、下拉、右键菜单）：`background: var(--pop-bg); backdrop-filter: var(--pop-blur); border: 1px solid var(--line-strong); border-radius: var(--r-card); box-shadow: var(--shadow-pop); padding: 6px`；条目高 30、圆角 7、hover `--hover`；距触发元素 4px。
- 命令面板（`.palette`）：宽 `min(600px, calc(100vw - 40px))`、顶部 `max(16px, 9vh)`、圆角 12、`--pop-bg` + `--pop-blur`、`--shadow-window`；搜索行高 40（14px 字，底部发丝线）；列表 `padding: 6px`；条目高 34、圆角 7，左侧 24×24 圆角 6 图标块（`--surface-3` 底，选中 `--surface-1` + `--accent-ink`）；选中项 `--accent-soft` 底；kbd 靠右。
- 灯箱：圆角 14、`--shadow-window`、底色 `--pop-bg`；关闭按钮 28×28 圆角 7 hover `--hover`。
- Toast：底部居中或右下，圆角 10、`--pop-bg`、`--shadow-pop`、12px、左侧 16px 语义色图标，`padding: 8px 12px`。
- 遮罩：`--scrim`，淡入 140ms。

### 7.6 空态、提示条、滚动条、焦点

- 空态（内嵌卡虚线版）：`border: 1px dashed var(--line-strong); border-radius: var(--r-inner); padding: 24px 16px; display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center`。32×32 圆角 8 的 `--accent-soft` 图标块（16px `--accent-ink` 图标）→ 标题 13/600（整页占位才用 22/600）→ 说明 12 `--text-tertiary` 最多两行 → 一枚 28px `.button--soft`（可无）。
- 提示条 `.inline-note`：内嵌卡同尺寸（圆角 10、`padding: 8px 10px`、字 12），底 `--surface-2` 默认；语义型换 soft 底 + 同色 1px 边 + 同色字。
- 滚动条：细、默认透明，滚动时浮现；卡片内滚动区独立滚动，不占布局槽。
- 焦点：`:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }`；输入类用 §6.4 的边色 + 2px 外环；鼠标点击不出环。
- `::selection`：`--accent-soft` 底。
- 动效：只用 `--transition-ui`（140ms），禁止 `transition: all`；浮层 140ms 淡入 + 4px 上移；`prefers-reduced-motion: reduce` 下全部 0.01ms。

### 7.7 阅读排版（MarkdownView，仍用六档字号）

- 正文 14/1.75，H1 22/600、H2 18/600（下 1px `--line`）、H3 14/600、H4 13/600；段落间距 0.8em。
- 引用：左 2px `--line-strong`，字 `--text-secondary`；行内代码 `--surface-3` 底、圆角 4、`padding: 1px 4px`、12 等宽；代码块 `--surface-3` 底、圆角 10、头部条 11 `--text-tertiary`（复制按钮 24×24 幽灵）；表格 1px `--line`、表头 `--surface-2` 底、字 12；图片圆角 10 + 1px `--line`；callout 用四类语义 soft 底 + 左侧 2px 同色边 + 标题 12/600；`hr` 用 `--line`。

### 7.8 文章内点阵大纲与对照译文（v0.6 新增）

- **点阵大纲**：正文右侧 16px 热区、点阵高度固定 1/3 垂直居中；默认 `opacity: 0`，指针进入热区淡入、离开淡出。点 4px 圆点，按标题顺序从 0.3 → 1 递增清晰度；悬停变金色并放大 1.5 倍；当前章节为 10px 空心圆环（2px `--accent` 边、透明底）。标题多时点阵内部滚动、隐藏滚动条，滚轮优先滚点阵。
- **悬停标签**：点左侧 4px，`--pop-bg` 底、1px `--line` 边、无阴影、圆角 `--r-card`，两行——上行 11/600 `--accent-ink`「二级标题」，下行 12/500 `--text-primary` 标题文本，最大 240px 自动换行。标签不投影（点阵不参与浮层层级）。
- **对照译文**：紧随原文段落之后的 `.md-translation` 卡片只保留 1px `--line-strong` 外框与 `--r-inner` 圆角；不加底色、不加左侧强调线、不加可见「译文」标签，也没有任何金色着重。正文 0.95em / 1.72 宋体、`--text-secondary`；外框是区分原文/译文的唯一视觉手段。无障碍名称仍为「译文」。
- 阅读与编辑模式共用同一套点阵视觉；编辑模式点阵由 CodeMirror 行坐标驱动，不额外加背景。

### 7.9 右栏文章关联栏（v0.7 新增）

- **位置与结构**：打开笔记后右栏卡片头部仍是「待审核 / 文章关联」文字切换；切到文章关联时卡片标题直接显示当前笔记标题（无笔记时仍为「审核台」），不重复面板名。主体自上而下七段：双链、二度关联、标签、文章简介、主要概念、未链接提及、图谱分析。段与段之间 1px `--line` 分隔，段标题 11/600 `--text-secondary`，计数用 16px 圆角 `--accent-soft` 底 + `--accent-ink` 11/600。
- **空态**：每段固定一句 11 `--text-tertiary` 的空态说明，不留空行，也不整段隐藏。
- **链接条目**：`.rail-link` 为 `--surface-2` 底、透明 1px 边、圆角 `--r-ctl`、内边距 5/8；主行 12/500 `--text-primary` 单行省略，辅行 11 `--text-tertiary`（反链摘要、`#标题`、`经 xx`、`出现 n 次`）。悬停换成 `--line-strong` 边 + `--shadow-control`。
- **返回按钮**：返回栈非空时栏顶出现 `.rail-article__back`——22px 高、`--r-pill`、`--surface-2` 底、11 字，内容为「← 上一篇标题」，单行省略。
- **标签**：`.rail-tag` 22px 高胶囊，1px `--line` 边、11 字；悬停边框转 `--accent`、字转 `--accent-ink`。
- **简介**：12/1.65 `--text-secondary`，长度由 kernel 截断，不加「摘要」等前缀。
- **概念格**：手动创建（输入框 + 「添加」按钮），列表项 1px `--line` 边、`--r-inner`、`--surface-2` 底；概念名 12/500；已有解释时右侧 5px 金色圆点；删除按钮 22×22 幽灵，悬停 `--danger-soft`。展开后的解释格是原生 textarea：`--surface-1` 底、1px `--line`、圆角 `--r-sm`、12/1.6、`resize: vertical`，最小高度 46px。不提供自动提取与「恢复已删除概念」。
- **图谱**：`.graph__canvas` 为 1:1 正方形、`--surface-2` 底、1px `--line` 边、圆角 `--r-inner`。边 0.5px `--line-strong`，二度边虚线；中心节点 `--accent` 实心且不可点，一/二环节点 `--surface-1` 底 + `--text-tertiary` 边，悬停与聚焦转金色；节点名 3.6 单位，一/二环显示截断标题。图例 11 `--text-tertiary`：「直接关联 n · 二度关联 m」。
- **色彩纪律**：整栏只用金、灰与红色删除悬停；不新增色相，不用底色区分段落。

### 7.10 媒体设置、朗读入口与提示词变量（v0.8 新增，CL-166～CL-170）

- **归属与布局**：设置窗口「连接与服务」分组包含「模型服务」「任务模型与翻译」「回答与生成」「知识库与检索」「文档导入与解析」「图像生成」「语音」；图像、语音与任务路由沿用 `settings-panel` 卡片与 `settings-field` 行距（12/12，内嵌卡不再套大卡）；字段按「一行两列」紧凑排列，页底保存栏统一显示状态与错误，不新建彩色卡片。
- **控件规格**：全部输入、下拉、数字框、按钮保持 28px 高、12px 字、圆角 `--r-ctl`；按钮仍只用五型（默认「保存 / 重新检测 / 连接检测 / 试听」为默认或 ghost，每页最多一枚 accent 实心按钮）；「清除」为 ghost/danger 悬停；密钥状态行与提示文案保持 11–12px，不显示 Key 明文或回显。
- **配图面板**：`image-gen-panel` 作为内嵌浮层（`--surface-1`、1px `--line`、圆角 `--r-inner`、`--shadow-pop`，不加橙描边）；提示词 textarea 用 12/1.6，预览缩略图网格 gap 6px、圆角 `--r-sm`、1px `--line`；「参考当前笔记」旁的发送范围说明用 11px `--text-tertiary` 明确列出标题与 1500 字符节选；「生成 / 确认插入」为 soft/accent 主操作，「取消 / 丢弃 / 重试生成」为 ghost/默认；进行中与失败状态只在面板内状态行表达，不用闪烁或发光。
- **朗读入口**：笔记「⋯」菜单里的「朗读全文 / 朗读选中」与对话回答操作区「朗读 / 停止朗读」同高排列；笔记菜单项统一为 32px 行高（16px `speaker` 图标 + 文案），与语音转写同属「语音」组、组间有分隔线；朗读中菜单项换 `stop` 图标与「停止朗读」；「朗读选中」无选区时禁用并以 `title` 说明原因；朗读播放中笔记头条在「⋯」旁浮出一枚 28px 停止图标按钮（`note-speak-stop`，方框停止图标），不加彩色描边、不位移；进度/失败状态行 11px `--text-tertiary`（失败 `--danger`），不占用正文区域。
- **模型路由与提示词变量**：对话/写作/翻译三项模型路由与翻译方式同处「任务模型与翻译」，路由用紧凑三行内嵌卡（标签 12/500 + 下拉 28px + 生效模型 11px `--text-tertiary`），不堆大卡片；系统提示词、Query 提示词、拒答文案与变量说明同处「提示词与回忆 › 系统提示词与变量」，变量说明为 11–12px 列表，预览结果用 `--surface-2` 凹槽块、12/1.6，未知/缺失提示用 `--warning`/`--danger` 文字，不加装饰性图标。
- **色彩纪律**：页面底色延续已选主题（浅色为默认；深色为深炭灰），装饰与强调只用现有橙色强调与羊皮纸金标记（金色只用于概念/引用点等既有语义），不引入新色相、木纹/布纹/皮纹/石纹/纸纹或哥特装饰；正文可读与输入顺滑优先。
- **语音输入按钮**：对话输入区左下角为 28px 麦克风图标按钮；笔记「⋯」菜单里是 32px 菜单项「语音转写」（mic 图标 + 文案），未配置转写服务时整颗不渲染；录音中该行变「停止并转写」+ 等宽 `mm:ss` 计时，并多出一行「取消录音」；转写中显示「正在转写…」与「取消」菜单项；失败原因用 `--danger` 文字（`.note-menu__error`）贴在条目下方，不弹大卡片、不发光。
- **非目标入口**：不新增管理员/多用户、会议助理、桌面助手、Echo/Beacon/Tab、开发者 API、浏览器扩展、移动版、实验功能与计划任务入口；没有真实能力的按钮一律不画。

---

## 8. 液态玻璃：可选开关（默认关；开启后 3px 边带 + 12px 内部磨砂；面无框、只留控件描边；中性冷雾背景）

令牌保留，不删除；默认关时必须与普通卡片完全一致（实色、无模糊、无动态背景、保留常规描边）。开启 `html[data-material='on']` 时，整页所有界面窗口、卡片与浮层统一变为液态玻璃，而不是只作用于浮层；玻璃模式下**面板/卡片/浮层/分隔线/徽章一律不描边，只有按钮、输入框、分段控件等控件保留描边，固定分组按钮共用一条外框**（ADR 0097）；**动态背景为低饱和中性冷灰/雾蓝，持续提高冷光对比、累计下调透光约 10% 并把内部磨砂收到 10px 让质感更通透，浅色为高明度冷雾白底上的冰蓝冷光，橙色只留给界面强调色**（ADR 0098/0099/0100/0101）；**液态玻璃开启时所有浮窗去掉外投影**（ADR 0100）。

**四参数（ADR 0096 修订 ADR 0095，浅深两色共用）**

| 参数          | 值   | 作用                                             |
| ------------- | ---- | ------------------------------------------------ |
| `--band`      | 3px  | 最外清晰边带宽度（内缩量，沿用 v2）              |
| `--lens-blur` | 10px | 内部磨砂模糊半径（ADR 0101 由 12px 收到 10px）   |
| `--ring-blur` | 2px  | 边缘带采样位移（边缘见光的折射采样）             |
| `--chroma`    | 0.35 | 左右 1px 冷色色散边强度（冰蓝/冷紫，0 即无色散） |

**几何冻结（材质开关不得改布局）**

- 几何令牌 `--gap` / `--r-card` / `--r-inner` 不得出现在任何 `[data-material]` 分支里；开关前后 `getBoundingClientRect()` 的 x / y / w / h 四分量差值必须为 0，`border-radius` 不随开关变。
- 材质层不得用 `transform` / `margin` / `padding` / 尺寸变化 / 负 `inset` 外扩，不得新增打乱层级的层叠上下文；覆盖层一律 `pointer-events: none`。
- 已经是 `absolute` / `fixed` 的浮层不得被材质规则改写 `position`，否则 `top` / `right` 会从「相对锚点」退化成「相对自身静态位置」，浮层整块跑位。
- 材质分支里不写裸 `backdrop-filter: blur(`，模糊只消费 `--glass-panel-blur` / `--glass-inner-blur` / `--glass-ring-blur`；不能用 `isolation: isolate`（它会成为 backdrop root，让子层采样不到页面）。窗口内新增 `position: fixed` 弹层仍必须 Portal 到 `document.body`。

**三层实现（全部是容器内部的绝对定位覆盖层，不改 DOM、不改状态判定区）**

- `::before`：`inset: var(--band)`，铺 `--glass-tint` 底色 + `var(--glass-panel-blur)`，于是最外 3px 保持清晰、内部是 10px 磨砂（ADR 0101）。底色因此从容器搬到覆盖层，容器自身 `background-color: transparent`。
- `::after`：`inset: 0`、`border: var(--band) solid transparent`，用 `linear-gradient(#000 0 0) content-box` 与 `border-box` 两层 mask 加 `mask-composite: exclude` 挖出 band 环，只在该环上做 `var(--glass-ring-blur)` 的 2px 纯模糊采样（不加 `saturate`/`brightness`，避免暗色热区被放大成霓虹边）。
- 容器自身：`border` 只保留 1px 宽度占位、颜色透明（`--glass-border: transparent`，ADR 0097）；面板方向光用 1px `inset` 阴影表达（上缘镜面高光 + 顶部柔和内发光 + 下缘内阴影 + 左右 1px 冷色色散边：冰蓝/冷紫），不铺 `background-image` 渐变。静态面板、内嵌卡与浮窗均无外投影（浮窗 `--glass-pop-shadow: none`，ADR 0100）。
- 面板与浮层用负层级（`z-index: -1`），文档顺序让环压在底色之上。面板内嵌卡与列表行（`.stat`、`.rail-link`、`.coverage-card` 等）**关闭 `::after` 边缘环**，内阴影只留顶部 1px 柔光 + 顶部内发光（去掉下缘/左右 1px 内边），避免小卡片四周的 1px 线或 3px 提亮带看起来仍像描边。

**面无框与控件描边（ADR 0097）**

- 面：面板/卡片/浮层/标题栏/状态栏/侧栏去掉描边，分块靠 3px 缝隙、玻璃底色厚度与顶部柔光；`.note-header__row--sub`、`.tag-filter`、`.verdict-filter`、`.rail-sec`、`.chat-head`、`.settings-nav`、`.chat-header-menu__section + .chat-header-menu__section` 等结构分隔线在玻璃模式下透明；只读徽章 `.publish-pill`、`.status-pill:not(.status-pill--editable)`、`.note-tools__status` 只留底色不描边。Markdown 正文表格/代码/引用与告警条（error banner、advisory）保留边框。
- 控件：默认 `.button`、输入框/下拉、`.status-pill--editable` 等继续用 `--glass-edge: var(--line)` 描边；悬停只换底色与顶部内高光，不再给面加描边。
- 分组按钮：`.seg` 天然共用一条外框；侧栏 `.verdict-filter` 用 `::before` 绝对定位画共用外框（`inset: 3px 8px`、1px `--glass-edge`、`--r-ctl`、`--glass-control` 底），内部 `.chip` 无边框、选中 `--accent-soft`、悬停 `--glass-state`，不改变任何元素 rect。标签筛选 `.tag-filter__chips` 可能换行，采用无描边浅底胶囊（`--glass-control`，选中 `--accent-soft`），不套整组大外框。

**控件与玻璃小格（ADR 0102）**

- 新增明暗令牌（只写 `inset` 1px 高光/内影，不铺渐变、不加外投影）：浅色 `--glass-control-highlight: rgb(255 255 255 / 82%)`、`--glass-control-shade: rgb(23 33 48 / 6%)`、`--glass-control-active-bg: rgb(255 255 255 / 92%)`、`--glass-tile-bg: rgb(255 255 255 / 68%)`；深色高光 16%、内影 22%、选中底 16%、`--glass-tile-bg: rgb(255 255 255 / 7%)`。派生 `--glass-control-shadow`（上下各 1px）、`--glass-control-active-shadow`、`--glass-pressed-shadow`（顶部内凹+底部反光）、`--glass-recessed-shadow`、`--glass-tile-shadow`、`--glass-accent-shadow`；降透明回落时全部置 `none`/实色。
- 按钮/状态：默认 `.button` 用控件内影，active 用按下内影；主/危险按钮用 `--glass-accent-shadow`；软按钮用 `--glass-control-shadow`；`.status-pill--editable`、`.rail-article__back`、`.rail-tag`、`.rail-tag-add` 用 `--glass-control` 底 + 控件内影；`.seg` 外层改用 `--glass-control` 底、`--glass-edge` 边与控件内影，当前段用 `--glass-control-active-bg` + 选中内影（不置 `none`），非当前段 hover 用 `--glass-state`。
- 共用外框与输入槽：`.verdict-filter::before` 加控件内影；`.tag-filter__chips .chip` 用 `--glass-control` 底+控件内影，选中用 `--accent-soft` + `--glass-state-shadow`；`.input`、`.chat-composer`、`.settings-nav__search` 未聚焦时用 `--glass-recessed-shadow` 表达凹槽。
- 玻璃小格：`.stat`、`.knowledge-stat`、`.rail-link`、`.concept` 用 `--glass-tile-bg` + `--glass-tile-shadow`（上下各 1px 内高光/内影），让无框面板上的小格有清晰边界与薄玻璃厚度；`.rail-link:hover`、`.concept[data-open='true']` 等既有状态规则保持更高优先级。所有控件和小格仍无外投影、无边框（控件保留 `--glass-edge` 描边）。

**可读性下限**

磨砂调整为 10px 后底色按主题分层（ADR 0096 第 4 条，ADR 0099 下调约 6%，ADR 0101 再下调约 4% 提升通透度）：浅色 `surface-1` 58%、`surface-2` 63%、`surface-3` 70%、rail 54%、chrome 57%、正文面板 69%、浮层 94%、控件 78%；深色 `surface-1` 62%、`surface-2` 66%、`surface-3` 73%、rail 60%、chrome 63%、正文面板 72%、浮层 94%、控件 12%。浅深内部磨砂都只 `blur()`，不叠 `saturate` / `brightness`（ADR 0098）；边缘环同样纯模糊，只有背景画布保留 `blur(1px) saturate(1.02) contrast(1.12)` 的冷雾对比滤镜（ADR 0101）。

```css
html[data-material='off'],
html:not([data-material]) {
  --band: 0px;
  --lens-blur: 0px;
  --ring-blur: 0px;
  --chroma: 0;
  --glass-panel-blur: none;
  --glass-inner-blur: none;
  --glass-border: var(--line);
  --glass-panel-shadow: var(--specular);
  --glass-inner-shadow: none;
  --glass-pop-shadow: var(--shadow-pop);
  --glass-state-shadow: none;
}

/* v3 四参数：边带宽不变，磨砂 10px（ADR 0101）、边缘采样 2px、色散 0.35，浅深共用。 */
html[data-material='on'] {
  --band: 3px;
  --lens-blur: 10px;
  --ring-blur: 2px;
  --chroma: 0.35;
  --glass-ring-blur: blur(var(--ring-blur));
  /* 冷雾配色：色散两侧都走冷色（冰蓝/冷紫），橙色只留给界面强调色。 */
  --glass-chroma-cool: rgb(150 195 255 / calc(var(--chroma) * 0.42));
  --glass-chroma-warm: rgb(178 170 255 / calc(var(--chroma) * 0.34));
}

/* 浅色：面板 58% < 卡片 63% < 内嵌槽 70% < 浮层 94%，正文面板 69%。 */
html[data-theme='light'][data-material='on'] {
  --surface-1: color-mix(in srgb, var(--surface-1-solid) 58%, transparent);
  --surface-2: color-mix(in srgb, var(--surface-2-solid) 63%, transparent);
  --surface-3: color-mix(in srgb, var(--surface-3-solid) 70%, transparent);
  --pop-bg: color-mix(in srgb, var(--surface-1-solid) 94%, transparent);
  --pop-blur: var(--glass-panel-blur);
  --glass-panel-blur: blur(var(--lens-blur));
  --glass-inner-blur: blur(var(--lens-blur));
  --glass-border: transparent;
  --glass-panel-shadow:
    inset 0 1px 0 var(--glass-specular-top), inset 0 2px 14px rgb(255 255 255 / 24%),
    inset 0 -1px 0 var(--glass-specular-bottom), inset 1px 0 0 var(--glass-chroma-cool),
    inset -1px 0 0 var(--glass-chroma-warm);
  --glass-inner-shadow:
    inset 0 1px 0 var(--glass-inner-top), inset 0 1px 10px rgb(255 255 255 / 18%);
  --glass-pop-shadow: none;
  --glass-state-shadow: inset 0 1px 0 var(--glass-inner-top);
}

/* 深色：材质基准，只模糊不提色；内部磨砂不叠 saturate/brightness。 */
html[data-theme='dark'][data-material='on'] {
  --surface-1: color-mix(in srgb, var(--surface-1-solid) 62%, transparent);
  --surface-2: color-mix(in srgb, var(--surface-2-solid) 66%, transparent);
  --surface-3: color-mix(in srgb, var(--surface-3-solid) 73%, transparent);
  --pop-bg: color-mix(in srgb, var(--surface-1-solid) 94%, transparent);
  --pop-blur: var(--glass-panel-blur);
  --glass-panel-blur: blur(var(--lens-blur));
  --glass-inner-blur: blur(var(--lens-blur));
  --glass-border: transparent;
  --glass-panel-shadow:
    inset 0 1px 0 var(--glass-specular-top), inset 0 2px 16px rgb(255 255 255 / 6%),
    inset 0 -1px 0 var(--glass-specular-bottom), inset 1px 0 0 var(--glass-chroma-cool),
    inset -1px 0 0 var(--glass-chroma-warm);
  --glass-inner-shadow:
    inset 0 1px 0 var(--glass-inner-top), inset 0 1px 10px rgb(255 255 255 / 5%);
  --glass-pop-shadow: none;
  --glass-state-shadow: inset 0 1px 0 var(--glass-inner-top);
}
```

- 一个状态：`--glass-state` / `--glass-state-shadow`（顶部内高光）统一悬停、选中、展开的薄玻璃；悬停不再给面加描边（`border-color: transparent`），主色只表达当前选中，不再各自造高光或投影。输入框是凹入的浅玻璃槽（`--glass-control` + `--glass-edge` 发丝边 + `--glass-recessed-shadow`）；嵌套在玻璃槽外壳内的 `.input`（如设置左栏「搜索设置」）只由外层壳承担玻璃，内层输入保持透明、无框、无内影（CL-410）。按钮/分段/小格的凸起明暗由 ADR 0102 令牌承担，焦点仍由主色边承担。
- 打开方式：设置中心「外观与配色」开关，只认 `<html data-material>`；默认必须是 `off`。关闭时 `--band` / `--lens-blur` / `--ring-blur` / `--chroma` 全部归零、不挂动态背景、零 GPU 开销，圆角缝隙为 12/10/3px 且与开启时完全一致。
- `prefers-reduced-transparency: reduce` 时同样把四参数归零、`--surface-*` 回落 `--*-solid` 实色，方向光/内阴影/状态内高光一并回落，浮窗保持无外投影（ADR 0100），并恢复 `--glass-border: var(--line)` 常规描边。
- 动态背景：组件与运动不变，配色为低饱和中性冷灰/雾蓝（`PALETTES` 深色石墨蓝灰底上的冷蓝微光、浅色高明度冷雾白底上的冰蓝冷光，橙色只留给界面强调色），两侧均拉开底与冷光的明暗对比、浅色控制饱和避免大块蓝雾（ADR 0099/0100/0101）；`MOTION.page.power` 从原始 0.82 压到 0.70、回调 0.76、再到 0.80 平衡压暗与通透；画布滤镜 `.liquid-backdrop .fluid-backdrop { filter: blur(1px) saturate(1.02) contrast(1.12); transform: scale(1.03); }`；30fps 节流、`prefers-reduced-motion` 停帧与像素上限不变。

## 9. 细节打磨 20 条（「效果不好」多半差在这些地方）

1. **一条左缘对齐线**：卡片头标题、卡片体内容、内嵌卡内容的左缘都在距卡片左边 12px 处；列表行/内嵌卡内部用 8px，形成 12 / 20 两级缩进，不要 13、14、15 混用。
2. **一条顶缘对齐线**：知识库、编辑卡、审核台三张卡的标题/工具栏文字基线在同一高度（用固定 36 / 40px 头实现）。
3. **一屏一主按钮**：其余动作一律 soft / 默认 / 幽灵；出现第二枚实心橙按钮就降级。
4. **图标统一**：同一行里图标只出现一种尺寸（按钮里 16，左导航 18）；图标颜色默认 `--text-tertiary`，按钮文字旁的图标继承文字色；不用实心面图标混在线性图标里。
5. **按钮文案 2–4 字动词**：「新建」「保存」「删除」「发布」「撤回」「重试」「取消」；长句放提示条，不进按钮。
6. **文本截断**：按钮 `white-space: nowrap`；面板标题单行省略；列表标题单行省略 + `title`；说明最多两行（`-webkit-line-clamp: 2`）；meta 不换行。
7. **卡片头最多两个动作**：一个文字按钮 + 一个图标按钮；更多动作收进 `⋯` 弹出菜单。
8. **数字对齐**：统计数字、计数、时间、百分比、行号一律等宽数字；右对齐的 meta 用 `margin-left: auto`。
9. **Hover 只做颜色**：底色/边色/文字色过渡 140ms；不位移、不放大、不加投影（仅「可点击的内嵌卡」hover 时边 `--line-strong` + `--shadow-control`）。
10. **选中态统一**：`--accent-soft` 底 + `--accent-ink` 字/图标，不加边框、不加左边色条、不加下划线。
11. **分隔线克制**：同一卡片内相邻区块之间才画 `1px --line`；列表行之间不画；卡片外不画；不出现「头底线 + 区块顶线」叠成双线（用 `:first-child` 去掉重复线）。
12. **状态只编码一次**：状态 pill 的软底已经表达了语义，不要再叠加彩色圆点；只有状态栏的「已同步 / 未保存」用 6px 圆点（`--success` / `--warning` + 3px 同色 soft 环）。
13. **内嵌卡之间的节奏**：`gap: 6px`；内嵌卡内 padding 10/12；卡片内第一个内嵌卡距头 6px、最后一个距底 12px。
14. **弹层条目 30–34px 高、圆角 7、hover 满宽底色**；浮层离触发点 4px；命令面板条目左图标块 24×24。
15. **编辑器不要「框中框」**：编辑器贴满编辑卡；行号列不铺底色不画竖线；滚动条细条浮现；当前行底色 `--hover` 亮度刚好可辨即可。
16. **空态三件套**：32px 图标块 + 13/600 标题 + 12 说明；没有可选动作时不要硬放按钮；整页占位页才用 22/600。
17. **过渡只过渡颜色类属性**（`--transition-ui`）；面板显隐直接 `hidden`，不要做宽度动画；`prefers-reduced-motion` 归零。
18. **暗色不叠黑**：深色投影最多两层（`--shadow-pop` / `--shadow-window` 自带），不做发光、不做彩色描边。
19. **响应式靠折行**：≤1180px 两翼 216 / 296；工具栏放不下就 `flex-wrap: wrap`；任何宽度下不缩字号、不缩控件尺寸、不出现横向滚动（1024×768 可完整操作）。英文等长文案先精简（设置导航 hint 单行、统计标签 ≤ 7 字符、按钮 1–2 词）再靠折行：暂存/头条操作按钮保持自然宽度整行折行，引用字段名与右栏标题不换行；笔记头条三语统一：控件（按钮/分段/状态胶囊/发布状态胶囊）统一 11px 令牌，简体与繁体字号一致；英文另收紧列间距至 4px、标题最小宽 80px、「Verdict」按钮省装饰图标，已审核笔记在 1280 下与简体同为两行（75px）；确需英文专属微调时用 `html[lang='en']` 局部限定。
20. **可访问性不回退**：`aria-pressed` / `aria-current` / `aria-label` / `data-testid` 原样保留；图标按钮必须有 `aria-label` + `title`；对比度浅色 `--text-tertiary` 对 `--surface-1` ≥ 4.5:1，深色 ≥ 5:1。

---

## 10. 反模式（出现即返工）

1. 深色纯黑底 `#000` / `#0b0d0f`；浅色用纯白当窗口底（卡片和窗口分不出来）。
2. 用橙色描边任何卡片、面板、编辑器容器或整行；一屏两枚以上实心橙按钮。
3. 按钮高 30 / 32 / 36，或同一行按钮高矮不一；字号出现 10.5 / 11.5 / 12.5 / 13.5。
4. 卡片缝 > 3px、卡片内边距 > 12px、窗口边距 > 3px（显得松散）。
5. 收起侧栏后还留着 44px 竖条、空白列或竖排文字。
6. 一排带边框的圆角按钮（按钮墙）——改 seg 或幽灵图标按钮。
7. Unicode 字符当图标（`✎ ☰ ▤ ◷ ‹ › ★` 一律改 SVG；只有软按钮文案里的 `＋` 可接受）。
8. 卡片嵌套三层；给列表行/按钮/标签再加卡片框；给空态再包一层卡。
9. 卡片常态外投影、四边内阴影、彩色发光；hover 时元素位移或放大。
10. `letter-spacing` 撑标题；中文界面 `uppercase`；竖排文字。
11. 写死 `#fff` / `rgba()` 不进令牌；`transition: all`。
12. 改路由、改信息架构、删功能入口、删改 `data-testid` / `aria-*`；新增运行时依赖（图标库、字体、UI 库）。

---

## 11. 验收红线（逐条打勾，全绿才算完成）

- [ ] `<html>` 是 `data-theme="light" data-material="off"`；清掉 localStorage 首次进入为浅色；`useTheme.test.tsx` 已改为断言默认浅色。
- [ ] 顶栏 / 左导航 / 知识库 / 编辑区 / 审核台 / 状态栏全部是卡片；任意两卡之间、窗口四边都是 3px 的 `--surface-0` 缝。
- [ ] 全屏 0 处 `#000` 背景、0 处橙色卡片描边；实心橙按钮 ≤ 1 枚。
- [ ] 所有按钮（含图标按钮、输入框、下拉、分段）高度 = 28px；字号只出现 11 / 12 / 13 / 14 / 18 / 22。
- [ ] 顶栏中线 21px 一条线：`trafficLightPosition {x:18, y:23}` 实测落点 18/15 + 12px 按钮直径 → 圆心 y=21；28px 图标按钮同为 y=21；macOS 下拖拽区从窗口坐标 78px 起（`--titlebar-lead: 75px`），顶栏无应用名、无第二行系统标题文字；全屏进出后位置不漂移。
- [ ] 卡片缝与外边距都是 3px；顶栏右侧五枚按钮顺序为「左栏 / 右栏 / 主题 / 最近任务 / 设置」。
- [ ] 左导航 52px 卡、36×36 圆角 9、18px 线性 SVG、无文字、无 Unicode 字符。
- [ ] 点击「收起知识库」后：知识库列消失、编辑卡补位、没有任何 44px 竖条或竖排字；「展开知识库」按钮仍在编辑卡工具栏左端；审核台同理在右端。
- [ ] 视图切换、结论检验、审核台页签都是 seg（无边框按钮排）。
- [ ] 所有卡片 `box-shadow` 只有 `--specular` 或 none；默认模式浮层为 `--shadow-pop`，命令面板/弹窗为 `--shadow-window`；液态玻璃开启后浮窗一律无外投影（ADR 0100）。
- [ ] `data-material="off"` 下任何元素都没有 `backdrop-filter`，卡片全为实色；改成 `on` 后所有窗口真实磨砂（`backdrop-filter` + 渐变 `::after` 高光边 + 20px 圆角/8px 缝隙）、内嵌卡片轻模糊并透出流体背景，画布仅 `blur(1px)`，设置/暂存/灯箱弹层挂在 `document.body` 且不被裁剪；`prefers-reduced-transparency` 下回落实色与原圆角。
- [ ] 编辑器贴满编辑卡，无独立边框、无聚焦变色；`panel-label`、`sidebar--collapsed`、`rail--collapsed`、`rail__toggle`、`button--chip` 相关 CSS 已删。
- [ ] 1440×900 浅 / 深 + 1024×768 截图核对：无溢出、无截断、无错位；三栏标题基线齐平。
- [ ] `pnpm check` 全绿；`pnpm test:e2e` 全绿；`pnpm gate:bundle-size` 通过；运行时依赖零新增。

---

## 12. 压缩版提示词（直接粘贴这段即可）

> 重写砚 Touchstone 界面视觉，风格＝冷静的浅色桌面工作台。只改视觉，不改路由/业务/`data-testid`/`aria-label`/`aria-pressed`，不加依赖，图标用内联线性 SVG（16px 按钮内 / 18px 左导航，`stroke-width 1.6`，`fill none`，圆头圆角），禁用 Unicode 字符当图标。
> **主题**：默认浅色（`<html data-theme="light" data-material="off">`，`tokens.css` 的 `:root` 即浅色，深色只写 `[data-theme='dark']`，`useTheme` 默认回退 light）；强调色固定橙：浅 `#a85108`/hover `#8d4104`/字 `#934606`/白字，深 `#efba7d`/`#f6cc9d`/`#f2c18b`/深字 `#36200c`，橙软底 12%（深 13%），只用主操作·选中·焦点三处，一屏最多一枚实心橙按钮，任何卡片/编辑器不许橙描边。
> **色板**：浅色窗口 `#edf0f4`、卡片 `#fff`、内嵌卡 `#f4f6f9`、凹槽 `#e9edf2`、导航卡 `#e4e9ef`、状态栏 `#fafbfd`、文字 `#1d2530/#4d5867/#687382`、边 `rgb(24 34 48/10%)`、强边 19%；深色窗口 `#141a22`、卡片 `#1e2530`、内嵌卡 `rgb(255 255 255/4%)`、凹槽 7%、导航 `#19202a`、状态栏 `#171d26`、文字 `#edf1f6/#b3bdc9/#94a0b0`、边 `rgb(255 255 255/9%)`、强边 18%。成功 `#247a45/#69d493`、警告 `#8a5a00/#efbf62`、危险 `#b4232f/#ff858d`，只做软底+同色字。
> **尺寸**：窗口内边距与所有卡片缝一律 3px（`--gap`），内嵌卡间距 6px；卡片圆角 12 + 1px 边 + 顶缘 `inset 0 1px 0` 高光、无外投影；内嵌卡圆角 10 + `--surface-2` 底 + 1px 边；控件圆角 7；卡片内边距 12、内嵌卡 10；头/工具栏 36/40、细条 32、顶栏卡 36、状态栏卡 28、左导航卡 52；**所有按钮、图标按钮、输入框、下拉、分段控件高度统一 28px**（放不下就换行，不缩）；投影只有三档：control `0 1px 2px/12%`、pop `0 12px 32px/18% + 0 2px 6px/8%`、window `0 24px 64px/24% + 0 3px 10px/10%`（深色相应 40%、55%/35%、62%/42%）。
> **字号六档**：11（元信息/计数/pill/状态栏，500）、12（按钮/输入/列表/说明，400–500）、13（面板与卡片标题 600、对话、编辑器等宽 13/1.7）、14（阅读正文 1.75）、18（笔记标题输入 600）、22（整页空态 600）；字重只用 400/500/600；字距 0；数字 `tabular-nums`。
> **布局**：`.app-shell` 三行 `36px / 1fr / 28px` + 3px gap + 3px padding（`--gap`）；顶栏卡左内边距 `var(--titlebar-lead)`（macOS 72px，其余 12px），交通灯由系统按 `trafficLightPosition {x:18,y:26}` 绘制（实测落点 18/18），与品牌、28px 图标按钮共用一条 24px 中线，禁止画假交通灯、禁止 `-webkit-app-region`；顶栏、左导航（52px）、知识库（244）、编辑卡（1fr）、审核台（316）、状态栏都是卡片；状态栏由 `App.tsx` 统一渲染成 28px 圆角卡；知识库统计做 4 个等宽内嵌小卡；拖放区与空态用虚线内嵌卡居中。
> **折叠**：删除 44px 折叠条与竖排标签；在编辑卡工具栏最左、最右各放一枚常驻 28×28 图标按钮控制知识库/审核台显隐（可访问名随状态在 收起/展开知识库、收起/展开阅读与审核 之间切换，`aria-pressed` 同步）；收起时 `<aside hidden>` 且网格列模板去掉该列，编辑卡补位，**不留空栏、不做宽度动画**。
> **控件**：按钮五型（accent 实心 / soft 橙软底 / 默认白底 1px 边 / ghost 透明 / danger 红，均 28 高、12px、圆角 7）；视图切换、结论检验、审核台页签用 seg（28 高轨道 `--surface-3` + 2px 内边距 + 22 高选中块白底 `--shadow-control`）；输入 28 高 focus 橙边 + 2px 橙 6% 外环；笔记标题 18/600 隐形边框；chip 22、pill 18、tag 20；列表行 30 高圆角 7 无边框、hover `--hover`、选中 `--accent-soft` 底 + `--accent-ink`。
> **玻璃开关**：保留 `--glass-*` 令牌；`html[data-material="off"]` 时全部实色无模糊、圆角/缝隙 12/10/3px；`on` 时窗口 20px 大圆角 + 8px 缝隙 + 真实 `backdrop-filter` 磨砂（24/26px）+ 只在边缘收口（顶缘光/内侧线/外缘发丝/短影，正面无渐变）+ 厚度分层 + 单一状态，动态背景组件不变仅画布 1px 模糊；固定弹层 Portal 到 body 后再给窗口加模糊，窗口不加 `isolation`；`prefers-reduced-transparency` 强制回落实色与原圆角。
> **动效**：140ms `cubic-bezier(.2,.75,.25,1)`，只过渡颜色/边框/阴影/透明度，禁 `transition: all`。做完跑 `pnpm check`、`pnpm test:e2e`，核对 1440×900 深浅与 1024×768 无溢出。

---

## 13. 非目标清单（不做、不留假入口）

- **AnythingLLM 非目标**：管理员/多用户、会议助理、桌面助手、Echo/Beacon/Tab、开发者 API、浏览器扩展、移动版、实验功能。
- **语音输入（STT）**：已实施（对话输入区与笔记「⋯」菜单里的麦克风按钮，录音权限只在点击时请求，未配置转写服务不渲染按钮），走 Rust 出口 `/v1/audio/transcriptions`。
- **应用内计划任务**：需要后台常驻调度与跨重启持久化，本轮评估后记录为未做，不提供空开关。
