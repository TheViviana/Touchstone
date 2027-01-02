# 图片导入基准样本（可分发子集）

本目录只放可提交的图片样本（ADR 0083 B3）。`manifest.json` 记录每份样本的哈希、字节数、尺寸、许可与来源；`expected/*.md` 与 `expected/*.json` 是 macOS Vision 实跑管线后的金样（标题按行高启发式判定，OCR 文本带摘要，需人工对照原图确认）。

## 样本与许可

- `clear-zh-page.png`：1200×1600，清晰中文印刷页（标题「备份策略」、中文正文与中英混排），本项目自制合成样本，CC0-1.0；金样 `expected/clear-zh-page.md` 与 `.json`。
- `phone-perspective-page.jpg`：960×1280，实拍越南语书页（透视、轻微阴影、红色笔迹划线），来源 Wikimedia Commons《60 - 70 vong》，作者 TRẦN ĐỨC SÔNG，许可 **CC BY-SA 4.0**（保留署名与相同方式共享）；金样 `expected/phone-perspective-page.md` 与 `.json`。实拍页含越南语变音符号，Vision 对手机拍摄页的识别会丢部分变音与标点，金样如实记录当次识别输出。
- `blank-page.png`：800×600 纯白页，本项目自制，CC0-1.0；用于验证无文字图片抛出 `IMPORT_NO_TEXT`（不落金样）。

## 金样口径

- 每页输出 `<!-- page: N -->` 锚点、整页原图嵌入（alt 为「第 N 页原图」）与重排正文；标题仅按行高启发式判定（≥ 1.25× 行高中位数、≤ 40 字、无句末标点）。
- `expected/*.json` 记录 `source` 计数、`title`、OCR 行数、平均置信度与低置信度（< 0.6）计数与样本；原生 OCR 不拆分页内插图、不保留表格/公式/链接/脚注结构，能力缺口写入 `limitations` 与 `unmeasured`。
- `expected/page-1.png` 与 `expected/page-1.jpg` 是对应样本整页原图的副本，仅用于让金样中的整页原图链接在仓库内可解析（`pnpm gate:docs` 校验），字节与源样本一致。
- 金样由 macOS Vision 真实执行生成（2027-01-02，本机 macOS）；Linux CI 只做静态清单与哈希校验，Rust 真实识别用例在 `#[cfg(target_os = "macos")]` 下运行。
