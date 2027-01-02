# 真实 PDF 基准样本（可分发子集）

本目录只放**可提交**的样本：公开文档、作者授权，或已彻底脱敏的真实文档。敏感原件放本机 `.touchstone-bench/raw/`，不要提交仓库。

每份样本需要三件套：

- 源文件：`<name>.pdf`
- 金样：`../expected-real/<name>.md` 与 `../expected-real/<name>.json`
- 登记：`manifest.json` 中一条记录

`manifest.json` 字段：

```json
{
  "files": {
    "report-01.pdf": {
      "kind": "pdf",
      "sha256": "<64 位十六进制>",
      "bytes": 123456,
      "pages": 12,
      "layer": "A|B|C|D|E|F|G|H",
      "source": "公开链接或“脱敏自真实样本”",
      "expected": "report-01"
    }
  }
}
```

采集规则：

1. 优先收"审核不通过"的真实导入，原样保留页面与表格，不裁剪、不删表。
2. 脱敏只改文字内容（姓名、账号、金额、联系方式），不改版面、字号、表格结构。
3. 改动后的文件视为新样本：重算 `sha256`/`bytes`，旧金样作废并在 `docs/ChangeLog.md` 说明。
4. 样本与金样一起评审；评测口径见 `docs/benchmarks/pdf-engine-ab.md`。

## 当前样本

- `ajp-delaware-fact-sheet.pdf`：The White House《American Jobs Plan State Fact Sheet: Delaware》，2 页，美国政府公有领域文件，layer A（单栏纯文本/项目符号）；金样 `../expected-real/ajp-delaware-fact-sheet.md` 与 `.json`，由 `pdfjs-dist` 独立按行/段落提取并核对标题、项目符号与段落顺序；登记见 `manifest.json`。

- `ajp-pa-fact-sheet.pdf`：The White House《American Jobs Plan State Fact Sheet: Pennsylvania》，2 页，美国政府公有领域文件，layer A；金样 `../expected-real/ajp-pa-fact-sheet.md` 与 `.json`。
- `ajp-ga-fact-sheet.pdf`：The White House《American Jobs Plan State Fact Sheet: Georgia》，2 页，美国政府公有领域文件，layer A；金样 `../expected-real/ajp-ga-fact-sheet.md` 与 `.json`。
