# 随笔栏目设计方案（Essays Column）

- **日期**：2026-08-30
- **状态**：已批准（待实现）
- **范围**：在现有 Hexo 博客（comic 主题）中新增一个独立的「随笔」栏目，用于记录大量简短的 Markdown 随记。

## 1. 目标与约束

- 随笔是「简短文字」，以 Markdown 编写。
- 随笔必须**独立于**技术文章体系：不进入首页 feed、归档、分类云、标签页。
- 列表页以「点击内联展开」为主要阅读方式（不跳转），同时保留每篇的独立可分享 URL。
- 沿用现有 comic 主题的视觉语言（奶黄底 `#fffef0`、黑描边 `#1a1a1a`、红 `#ef4444`、黄 `#facc15`）。

## 2. 背景：现有架构要点

- Hexo 5.4.2。仅 `source/_posts/` 下的文件被视为 **posts**，会进入首页、归档、分类、标签。
- `source/` 下其他位置的 `.md` 文件会被当作 **pages**（`site.pages`），**不会**进入上述 posts 体系 —— 这正是随笔隔离的关键。
- 主题已支持自定义 layout（`tools`、`tool-page`）和自定义 generator（`themes/comic/scripts/raw-md.js`）。
- 导航由 `themes/comic/layout/_partial/nav.ejs` 依据 `theme.menu` 渲染；高亮判断为精确相等匹配。

## 3. 内容模型与存储

- 每篇随笔：独立 Markdown 文件 `source/essays/<slug>.md`。
- Front-matter 约定：

```yaml
---
title: 随笔标题
date: 2026-08-30 12:00:00
layout: essay
tags:            # 可选
  - 日常
excerpt: 一句话摘要（可选，列表卡片上展示）
---
正文，支持 Markdown。
```

- 因为位于 `source/essays/` 而非 `source/_posts/`，这些文件被 Hexo 当作 pages，自动隔离于技术博客 feed/归档/分类/标签。

## 4. 页面与路由

| 文件 | layout | 路由 | 说明 |
|------|--------|------|------|
| `source/essays/index.md` | `essays` | `/essays/` | 随笔列表页（时间线 + 内联展开） |
| `source/essays/<slug>.md` | `essay` | `/essays/<slug>/` | 每篇随笔的独立页（自动生成，可分享/SEO） |

- 独立文章页由 Hexo 页面生成器免费提供，无需自定义 generator；列表页仅负责聚合与交互。

## 5. 列表页 UI（核心交互）

- 模板 `themes/comic/layout/essays.ejs`：
  - 从 `site.pages` 过滤出 `layout === 'essay'` 且 `path` 以 `essays/` 开头的页面，按 `date` 倒序排序。
  - 渲染时间线：每条为一个 `.essay-item`，含「日期 + 标题 + 可选摘要」。
  - 每个 `.essay-item` 内嵌完整 Markdown 内容于 `.essay-body`（默认隐藏）。
- 交互（纯前端）：点击标题/卡片头部 → 切换 `.is-open` 类 → 展开/收起内容；提供「永久链接」图标跳转到独立页 `post.path`。支持键盘（`role="button"` + `tabindex`，Enter/Space 切换）与 `aria-expanded`。
- 列表页头部沿用 `page-header` 风格（`随笔` 徽标 + 标题 + 描述，描述取 `page.description`）。

## 6. 独立随笔页

- 模板 `themes/comic/layout/essay.ejs`：轻量版文章页。
  - 展示标题、日期、标签（若有）、Markdown 正文。
  - 复用 `post.ejs` 中的图片点击放大 + 代码块复制按钮逻辑（精简版），保证含代码/图片的随笔体验一致。
  - **不**包含技术文章的「转载标识 / 上一篇下一篇 / CC 声明」等较重元素，保持随笔的轻量感。

## 7. 导航与主题配置

- `themes/comic/_config.yml` 的 `menu` 新增一项：

```yaml
menu:
  首页: /
  分类: /categories
  标签: /tags
  归档: /archives
  工具: /tools
  随笔: /essays
```

- `themes/comic/layout/_partial/nav.ejs` 高亮判断增强：对非空子路径菜单项（非 `/`），当 `page.path`（去掉末尾 `index.html` 后）以该菜单路径开头时判定为 active。确保进入 `/essays/...` 时「随笔」正确高亮，同时不影响现有首页精确匹配逻辑。

## 8. 样式

- 在 `themes/comic/source/css/main.css` 新增 `.essay-*` 相关类：
  - 时间线竖线、节点圆点。
  - 卡片外观（黑描边、圆角、hover 抬升/变色）。
  - 展开/收起过渡（基于 `max-height` 或 `grid-template-rows` 的轻量动画）。
  - 标题 hover、摘要与标签样式。
- 全部沿用主题现有配色与字体，不引入外部依赖。

## 9. 写作工作流

- 新增 `scaffolds/essay.md` 脚手架：

```yaml
---
title: {{ title }}
date: {{ date }}
layout: essay
tags:
excerpt:
---
```

- 文档约定：在 `source/essays/` 下新建 `<slug>.md`（可复制脚手架内容），运行 `hexo clean && hexo generate` 后即出现在栏目。无需改其他配置。

## 10. 不在范围内（YAGNI）

- 不做随笔的 RSS / 独立 sitemap（随站点 sitemap 自动包含即可）。
- 不做随笔的评论、点赞、字数统计。
- 不做分类/标签归档页（随笔刻意不进入全局分类标签体系）。
- 不改造现有首页/归档逻辑（仅扩展 nav 高亮）。

## 11. 验证

1. 放置 2–3 篇示例随笔于 `source/essays/`。
2. `hexo clean && hexo generate`，启动 `hexo server` 本地预览。
3. 检查：
   - `/essays/` 正确列出随笔，按日期倒序，时间线视觉正确。
   - 点击卡片可内联展开/收起完整 Markdown；含代码块可复制、图片可点击放大。
   - 独立页 `/essays/<slug>/` 正常渲染。
   - 导航「随笔」在 `/essays/...` 下正确高亮；首页/归档/分类/标签**不**出现随笔。
   - 移动端布局正常、无横向溢出。
4. `hexo generate` 无报错；`public/` 产出对应文件。
