# ADR 0013 · Markdown 解析与渲染内核采用 micromark + mdast

- 状态：已接受
- 日期：2026-12-22
- 关联：ADR 0004（CodeMirror 6 源码编辑器）、ADR 0008（导入解析栈）、`Prompt.md` 4.1、6.1.1、8.2.1

## 背景

M1 的阅读区是一个 140 行手写解析器：只识别标题、段落、代码、引用、分隔线、列表、表格七种块，行内只处理粗体、行内代码与 http 链接。结果是：

- 图片完全不渲染，导入链路写入的 `attachments/<sha256>` 在阅读区变成字面文本；
- 列表不能嵌套，任务列表、脚注、删除线、自动链接、转义缺失；
- 标题没有锚点，无法做目录、跳转与滚动定位；
- 没有源码位置，引用回跳只能靠字符串搜索。

ArcMD 的调研结论是：它是纯 Go + MyGo 原生应用，代码不可复用；可借鉴的是 Markdown 方言与交互（源码/分栏、目录、双链、图片查看、命令面板）。其中富文本所见即所得与 `Prompt.md` 4.1 第 7 条冲突，明确不跟随。

## 决策

1. **解析器**：采用 `micromark` + `mdast-util-from-markdown`，扩展 `micromark-extension-gfm`、`mdast-util-gfm`、`micromark-extension-math`、`mdast-util-math`。解析函数放在 kernel（`src/kernel/markdown/parse.ts`），保持纯函数、可单测、无 React 依赖。
2. **自定义方言**：不 fork 语法扩展，统一在 mdast 上做变换——`[[目标#章节|别名]]` 转为带 `data.wiki` 的 link，`==高亮==` 转为带 `data.mark` 的 strong，`#标签` 转为带 `data.tag` 的 link，`> [!NOTE]` 转为带 `data.callout` 的 blockquote，标题写入 `data.id`。变换只处理 text 节点，代码区域天然不受影响。
3. **渲染**：自写 mdast → React，不引入 `markdown-it` + HTML 字符串，也不引入 `remark-rehype` + sanitizer。理由是本项目需要图片解析器、双链按钮、callout、代码复制、公式懒加载等自定义组件，直接映射 React 比“HTML + 事件委托 + sanitizer”更短、更安全。
4. **HTML 安全**：不执行任意 HTML，只渲染 `kbd/mark/sup/sub/b/i/code/br` 与 `details/summary` 白名单；未知标签整体按文本输出。外部链接仅允许 http/https/mailto；`javascript:` 等协议降级为文本。
5. **按需加载**：KaTeX、highlight.js 语言包、CodeMirror 查找面板与双链补全全部动态导入，首屏 JS 不增加；未知语言回退为纯文本，公式渲染失败回退为 LaTeX 源码。
6. **图片**：新增 `AssetResolver` 服务，按工作区相对路径读取字节、生成并缓存 object URL；拒绝绝对路径、协议与 `..`。外部图片默认不发起网络请求，用户点击后才加载。粘贴/拖入图片经 `AttachmentService` 写入 `attachments/<sha256>.<ext>` 后插入 Markdown。
7. **知识网络**：双链、反向链接、标签统计都是只读派生索引（`src/kernel/knowledge.ts`），不写入 frontmatter；指向缺失笔记的链接进入 `unresolved` 并由界面提示。
8. **视图**：保持源码编辑 + 分栏/阅读三态，不做富文本编辑器；分栏预览由同一棵 AST 渲染，滚动比例同步。

## 备选方案与被否原因

| 方案                             | 否因                                                                                      |
| -------------------------------- | ----------------------------------------------------------------------------------------- |
| 继续手写解析器                   | 正确性无法覆盖 CommonMark/GFM；每加一种语法都要改状态机，且拿不到源码位置                 |
| markdown-it + 插件               | token 流适合拼 HTML；自定义 React 组件仍需二次解析，且必须额外引入 sanitizer 才能安全渲染 |
| remark + rehype + react-markdown | 链路更长、依赖更多，渲染控制力反而下降；本项目的节点种类有限，直接映射更直接              |
| 富文本所见即所得（ArcMD 核心）   | 与 `Prompt.md` 4.1 第 7 条冲突；富文本模型会破坏“Markdown 是唯一真相”的落盘契约           |
| Mermaid                          | 单块 gzip 超过 500 KB 门禁，收益与维护成本不匹配，明确不做                                |

## 后果

- 新增运行时依赖（均为 MIT）：`micromark`、`mdast-util-from-markdown`、`mdast-util-gfm`、`micromark-extension-gfm`、`mdast-util-math`、`micromark-extension-math`、`mdast-util-to-string`、`unist-util-visit`、`katex`、`highlight.js`、`@codemirror/search`、`@codemirror/autocomplete`。解析器进入首屏，其余进入懒加载块。
- 阅读区能力与 `Prompt.md` 6.1.1 绑定；大纲、双链、标签、反向链接的语义由 kernel 单测锁定。
- 限制：不展开 `![[笔记#章节]]` 的章节嵌入（当前按普通双链渲染）；HTML 只支持白名单行内标签；双链不支持别名以外的查询参数；Mermaid 不渲染。

## 验证

- `pnpm test:unit`：kernel 解析/变换/索引、渲染组件、编辑器命令与补全、资产服务均有断言。
- `pnpm check`：lint、format、typecheck、单元测试、构建、体积、文档、许可门禁全绿。
- 体积：首屏不引入 KaTeX/highlight.js；懒加载块受 500 KB 单块门禁约束。
