# 表格格式转换工具（CSV ↔ Markdown ↔ XLSX）设计文档

日期：2026-08-30
状态：已确认，待实现

## 1. 目标

在现有博客「工具箱」中新增一个纯前端工具，支持 CSV、Markdown 表格、XLSX 三种格式的**任意两两互转**，并实时表格预览。

- 输入：粘贴文本 或 上传文件（`.csv` / `.md` / `.xlsx`）
- 输出：CSV / Markdown / XLSX 三种格式下载
- 全部逻辑在浏览器内完成，无后端，可离线使用

## 2. 定位与一致性

新增第三个工具箱成员，与「Markdown 图表渲染」「Favicon 生成器」并列。

- 页面：`source/tools/table-converter/index.md`（`layout: table-converter`）
- 入口：在 `source/tools/index.md` 的 `tools` 数组中追加一项
- 样式复用现有 `.tool-split` / `.tool-editor` / `.tool-preview` / `.tool-bar` / `.fav-tabs` 体系，仅追加少量表格预览相关 CSS

## 3. 文件结构

| 文件 | 作用 |
|------|------|
| `themes/comic/layout/table-converter.ejs` | 页面骨架（上下结构：上输入 / 下预览+导出） |
| `themes/comic/source/js/table-converter.js` | 全部转换逻辑（CSV/MD 手写，xlsx 用 SheetJS） |
| `themes/comic/source/js/xlsx.full.min.js` | SheetJS 0.18.5（已下载，约 881KB） |
| `themes/comic/source/css/main.css` | 追加表格预览与上下布局样式 |
| `source/tools/table-converter/index.md` | 页面 frontmatter（标题、描述、示例数据） |
| `source/tools/index.md` | 在 `tools` 数组中追加该工具的卡片入口 |

不复用 `tool-page.ejs`：它强耦合 mermaid（加载脚本 + mermaid 专用 JS），转换器逻辑独立，单独布局更干净。

## 4. 数据模型

所有格式统一归一化为**二维字符串数组** `rows: string[][]`（首行视为表头，但转换不强制区分），作为中间表示：

- 解析：各格式 → `rows`
- 序列化：`rows` → 各格式

### 4.1 CSV

- 解析：手写状态机，正确处理
  - 字段内逗号（引号包裹）
  - 字段内双引号（转义为 `""`）
  - 字段内换行（引号包裹）
  - 末尾换行容错
- 序列化：字段含逗号/引号/换行时用双引号包裹，内部引号转义为 `""`，统一 `\n` 行分隔

### 4.2 Markdown 表格

- 解析：
  - 仅处理「看起来像表格」的内容：以 `|` 分隔的行
  - 丢弃表头下方的对齐行（内容为 `---` / `:--` / `--:` 等）
  - 每行 trim 首尾 `|`，按 `|` 切分，单元格 trim
  - 处理单元格内转义竖线 `\|`
  - 兼容首行无前后 `|` 的宽松写法
- 序列化：
  - 每行用 `|` 包裹，`|` 分隔单元格
  - 第二行自动插入对齐行 `| --- | --- |`
  - 单元格内 `|` 转义为 `\|`

### 4.3 XLSX

- 读：`XLSX.read(data, {type: 'array' | 'binary'})` → 取首个 sheet → `XLSX.utils.sheet_to_json(ws, {header: 1, defval: '', raw: false})` → `rows`
- 写：`XLSX.utils.aoa_to_sheet(rows)` → `XLSX.write(wb, {bookType: 'xlsx', type: 'array'})` → Blob 下载
- 单元格统一为字符串，空单元格补 `''`，避免 `undefined` 列错位

## 5. 布局（上下结构）

页面自上而下：

### 上方「输入源」卡片（`.tool-editor`）
- 标签页（复用 `.fav-tabs` / `.fav-panel`）：
  - **粘贴文本**：`<textarea>` 直接输入
  - **上传文件**：`<input type="file" accept=".csv,.md,.markdown,.xlsx">`
- 格式选择行：
  - 自动识别（默认）：上传时按扩展名，粘贴时按内容嗅探（含 `<table`、多为 `|..|` 行 → Markdown；含逗号/分号且行列整齐 → CSV；否则 Markdown）
  - 手动下拉覆盖：CSV / Markdown / XLSX
- 按钮：清空、示例（填入一段 Markdown 示例表格）

### 下方「预览与导出」卡片（`.tool-preview`）
- 左/上：实时 HTML `<table>` 预览（`.tc-table`，溢出滚动，表头 sticky）
- 右/下操作区：
  - 三个导出按钮：CSV / Markdown / XLSX
  - 导出前将当前 `rows` 序列化为目标格式并触发下载
- `.tool-error`：解析失败红字提示，不清空已输入内容
- `.tool-placeholder`：空输入占位提示

### 数据流
```
输入(粘贴/上传) → 解析(parseCSV/parseMD/parseXLSX) → rows(string[][])
   → 渲染 HTML 表格预览
导出按钮 → 序列化(toCSV/toMD/toXLSX) → 下载
```
粘贴输入：debounce 400ms 自动解析+预览。
文件上传：change 即解析+预览，并据扩展名预设格式。

## 6. 错误处理

- 解析失败：右栏显示 `.tool-error`（红色），保留输入，不渲染表格
- 空输入：显示 `.tool-placeholder`
- XLSX 读取使用 `FileReader` / `arrayBuffer`，异步处理避免卡 UI；读取失败提示具体错误
- 导出时若 `rows` 为空则禁用按钮或提示

## 7. 测试与验证

1. 本地 `hexo server`，访问 `/tools/table-converter/`
2. 粘贴一段 Markdown 表格 → 预览正确 → 导出 CSV / XLSX 正确
3. 粘贴 CSV → 预览正确 → 导出 Markdown / XLSX 正确
4. 上传一个真实 `.xlsx` → 预览正确 → 导出 CSV / Markdown 正确
5. 边界：含逗号/换行的 CSV 字段、含 `|` 的 Markdown 单元格、空单元格、对齐行解析
6. 验证生成的 XLSX 能被 Excel / 再次上传解析（往返一致）

## 8. 不在范围内（YAGNI）

- 表格在线编辑（v1 预览只读）
- 多 sheet xlsx、公式、样式、合并单元格
- 反向渲染 xlsx 样式到 Markdown
