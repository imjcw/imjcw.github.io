# 随笔栏目 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 comic 主题的 Hexo 博客中新增独立「随笔」栏目，支持以 Markdown 撰写短随笔、时间线列表内联展开阅读、独立可分享页，且不混入技术文章 feed。

**Architecture:** 随笔存为 `source/essays/*.md`（`layout: essay`），作为 Hexo **页面**而非文章，天然隔离于首页/归档/分类/标签。列表页 `essays.ejs` 从 `site.pages` 过滤随笔渲染时间线并纯前端内联展开；独立页 `essay.ejs` 复用文章页的代码复制 + 图片灯箱脚本（抽取为共享 partial，DRY）。

**Tech Stack:** Hexo 5.4.2、EJS 模板、原生 CSS、原生 JS（无构建步骤、无外部依赖）。

## Global Constraints

- 平台：Windows / Git Bash。命令用 `npx hexo ...`。
- 主题目录：`themes/comic/`。布局在 `themes/comic/layout/`，脚本在 `themes/comic/scripts/`，样式在 `themes/comic/source/css/main.css`。
- 配色（沿用，勿引入新色）：奶黄底 `#fffef0`、黑描边 `#1a1a1a`、红 `#ef4444`、黄 `#facc15`、蓝 `#3b82f6`。
- 已启用 `hexo-neat`（HTML/CSS/JS 压缩），`public/` 内 HTML 为压缩单行 → 用 `grep -q`/`grep -o ... | wc -l` 断言，勿依赖换行。
- 本项目无单元测试框架；「测试」= `hexo clean && hexo generate` 成功 + `public/` 产物 `ls`/`grep` 断言 + `hexo server` 浏览器行为核验。
- 每个任务结束提交一次，提交信息用中文 `feat:/refactor:` 前缀。

---

## File Structure

| 文件 | 责任 | 动作 |
|------|------|------|
| `themes/comic/layout/_partial/article-scripts.ejs` | 文章交互脚本（代码复制按钮 + 图片点击放大灯箱），供文章页与随笔页共享 | 新建（从 `post.ejs` 抽取） |
| `themes/comic/layout/post.ejs` | 技术文章页；改为引用共享 partial | 修改 |
| `themes/comic/layout/essay.ejs` | 随笔独立页（轻量） | 新建 |
| `themes/comic/layout/essays.ejs` | 随笔列表页（时间线 + 内联展开） | 新建 |
| `scaffolds/essay.md` | 随笔脚手架 | 新建 |
| `source/essays/index.md` | 列表页数据源 | 新建 |
| `source/essays/essay-kickoff.md` | 示例随笔 1 | 新建（可保留为首篇） |
| `source/essays/essay-with-code.md` | 示例随笔 2（含代码块，验证复制） | 新建（可保留为首篇） |
| `themes/comic/_config.yml` | 导航菜单 | 修改 |
| `themes/comic/layout/_partial/nav.ejs` | 导航高亮逻辑 | 修改 |
| `themes/comic/source/css/main.css` | 随笔时间线 + 列表样式 | 修改（追加） |

---

### Task 1: 抽取文章交互脚本为共享 partial

将 `post.ejs` 中的「代码复制按钮 + 图片点击放大灯箱」两个 `<script>` 抽到 `_partial/article-scripts.ejs`，`post.ejs` 改为引用，确保文章页行为零变化。后续随笔独立页复用此 partial。

**Files:**
- Create: `themes/comic/layout/_partial/article-scripts.ejs`
- Modify: `themes/comic/layout/post.ejs`

**Interfaces:**
- Produces: partial `_partial/article-scripts.ejs`，被 `<%- partial('_partial/article-scripts.ejs') %>` 引用；内部查询 `.post-content` 元素。依赖页面中存在 `<article class="post-content">`（文章页与随笔独立页均满足）。

- [ ] **Step 1: 新建 partial 文件，内容为从 post.ejs 抽取的两个 script 块（逐字搬移，不改一行）**

`themes/comic/layout/_partial/article-scripts.ejs`：

```ejs
  <script>
    (function () {
      var article = document.querySelector('.post-content');
      if (!article) return;

      // Add real copy button element
      article.querySelectorAll('figure.highlight').forEach(function (fig) {
        var btn = document.createElement('span');
        btn.className = 'code-copy-btn';
        btn.setAttribute('title', '复制代码');
        fig.appendChild(btn);
      });

      article.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('.code-copy-btn') : null;
        if (btn) {
          var fig = btn.parentElement;
          var pre = fig.querySelector('pre');
          if (pre) {
            navigator.clipboard.writeText(pre.innerText || pre.textContent).then(function () {
              var old = fig.querySelector('.code-copy-bubble');
              if (old) old.remove();
              var bubble = document.createElement('span');
              bubble.className = 'code-copy-bubble';
              bubble.textContent = '已复制';
              fig.appendChild(bubble);
              requestAnimationFrame(function () { bubble.classList.add('show'); });
              setTimeout(function () {
                bubble.classList.remove('show');
                setTimeout(function () { bubble.remove(); }, 200);
              }, 1200);
            }).catch(function () {});
          }
          return;
        }

        // Image lightbox
        var img = e.target.closest ? e.target.closest('img') : null;
        if (img && img.classList.contains('post-img-clickable')) {
          e.preventDefault();
          imgPreview.open(img);
        }
      });

      // Make images clickable + add caption from alt + loading animation
      article.querySelectorAll('img').forEach(function (img) {
        img.classList.add('post-img-clickable');
        img.style.cursor = 'pointer';
        if (img.complete) {
          img.classList.add('img-loaded');
        } else {
          img.addEventListener('load', function () {
            img.classList.add('img-loaded');
          });
          img.addEventListener('error', function () {
            img.classList.add('img-loaded');
          });
        }
        if (img.alt) {
          var cap = document.createElement('div');
          cap.className = 'post-img-caption';
          cap.textContent = img.alt;
          img.parentNode.insertBefore(cap, img.nextSibling);
        }
      });
    })();
  </script>

  <script>
    var imgPreview = (function () {
      var overlay = null;
      var box = null;
      var imgEl = null;
      var closeBtn = null;
      var zoomInBtn = null, zoomOutBtn = null, resetBtn = null, zoomLabel = null;

      var scale = 1;
      var panX = 0, panY = 0;
      var isPanning = false;
      var panStartX = 0, panStartY = 0;
      var initialized = false;

      function build() {
        overlay = document.createElement('div');
        overlay.className = 'img-preview-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('tabindex', '-1');

        box = document.createElement('div');
        box.className = 'img-preview-box';

        imgEl = document.createElement('img');
        imgEl.className = 'img-preview-img';
        imgEl.draggable = false;
        box.appendChild(imgEl);

        // Zoom controls
        var controls = document.createElement('div');
        controls.className = 'img-preview-controls';

        zoomOutBtn = document.createElement('span');
        zoomOutBtn.className = 'img-preview-zoom-out';
        zoomOutBtn.title = '缩小';
        zoomOutBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M6 12 H18" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';
        zoomOutBtn.addEventListener('click', function () { applyZoom(-0.2, innerWidth / 2, innerHeight / 2); });

        zoomLabel = document.createElement('span');
        zoomLabel.className = 'img-preview-zoom-label';
        zoomLabel.textContent = '100%';

        zoomInBtn = document.createElement('span');
        zoomInBtn.className = 'img-preview-zoom-in';
        zoomInBtn.title = '放大';
        zoomInBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 6 V18 M6 12 H18" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';
        zoomInBtn.addEventListener('click', function () { applyZoom(0.2, innerWidth / 2, innerHeight / 2); });

        resetBtn = document.createElement('span');
        resetBtn.className = 'img-preview-reset';
        resetBtn.title = '重置';
        resetBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 12a8 8 0 1 1 2 5.7" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round"/><polyline points="4,4 4,10 10,10" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        resetBtn.addEventListener('click', reset);

        controls.appendChild(zoomOutBtn);
        controls.appendChild(zoomLabel);
        controls.appendChild(zoomInBtn);
        controls.appendChild(resetBtn);
        overlay.appendChild(controls);

        closeBtn = document.createElement('span');
        closeBtn.className = 'img-preview-close';
        closeBtn.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M6 6 L18 18 M18 6 L6 18" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round"/></svg>';
        overlay.appendChild(closeBtn);

        overlay.appendChild(box);
        document.body.appendChild(overlay);

        closeBtn.addEventListener('click', close);
        overlay.addEventListener('click', function (e) {
          if (e.target === overlay) close();
        });

        overlay.addEventListener('wheel', function (e) {
          e.preventDefault();
          var delta = -e.deltaY * 0.001;
          if (Math.abs(delta) < 0.01) return;
          applyZoom(delta * 3, e.clientX, e.clientY);
        }, { passive: false });

        overlay.addEventListener('mousedown', function (e) {
          if (e.target.closest('.img-preview-controls')) return;
          if (e.target.classList.contains('img-preview-close')) return;
          isPanning = true;
          panStartX = e.clientX - panX;
          panStartY = e.clientY - panY;
          applyTransform();
        });

        document.addEventListener('mousemove', function (e) {
          if (!isPanning) return;
          panX = e.clientX - panStartX;
          panY = e.clientY - panStartY;
          applyTransform();
        });

        document.addEventListener('mouseup', function () {
          if (isPanning) {
            isPanning = false;
            applyTransform();
          }
        });

        document.addEventListener('keydown', function (e) {
          if (!overlay || !overlay.classList.contains('visible')) return;
          if (e.key === 'Escape') { close(); return; }
          if (e.key === '+' || e.key === '=') { applyZoom(0.2, innerWidth / 2, innerHeight / 2); }
          if (e.key === '-') { applyZoom(-0.2, innerWidth / 2, innerHeight / 2); }
          if (e.key === '0') { reset(); }
        });

        initialized = true;
      }

      function applyZoom(delta, cx, cy) {
        var newScale = Math.max(0.1, Math.min(10, scale + delta));
        if (newScale === scale) return;
        var oldScale = scale;
        scale = newScale;
        var factor = scale / oldScale;
        var cxRel = cx - innerWidth / 2;
        var cyRel = cy - innerHeight / 2;
        panX = cxRel * (1 - factor) + factor * panX;
        panY = cyRel * (1 - factor) + factor * panY;
        applyTransform();
      }

      function applyTransform() {
        if (!imgEl) return;
        imgEl.style.transform = 'scale(' + scale + ') translate(' + (panX / scale) + 'px, ' + (panY / scale) + 'px)';
        imgEl.style.transformOrigin = 'center center';
        zoomLabel.textContent = Math.round(scale * 100) + '%';
        imgEl.style.cursor = isPanning ? 'grabbing' : 'grab';
        box.style.cursor = isPanning ? 'grabbing' : 'grab';
      }

      function reset() {
        scale = 1;
        panX = 0;
        panY = 0;
        applyTransform();
      }

      function open(srcImg) {
        if (!overlay) build();
        imgEl.src = srcImg.src;
        imgEl.alt = srcImg.alt || '';
        scale = 1;
        panX = 0;
        panY = 0;
        applyTransform();
        overlay.classList.add('visible');
        document.body.style.overflow = 'hidden';
      }

      function close() {
        if (!overlay) return;
        overlay.classList.remove('visible');
        document.body.style.overflow = '';
      }

      return { open: open };
    })();
  </script>
```

- [ ] **Step 2: 在 post.ejs 中用 partial 引用替换被抽取的两个 script 块**

定位 `themes/comic/layout/post.ejs` 中从 `<script>\n    (function () {\n      var article = document.querySelector('.post-content');` 开始、到 imgPreview 块结尾 `})();\n  </script>` 为止的两个连续 `<script>` 块，整段替换为：

```ejs
  <%- partial('_partial/article-scripts.ejs') %>
```

保留其后「mermaid 条件加载」的 `<script>`（`<% if (page.content && (page.content.indexOf('<div class="mermaid-svg"') > -1)) { %>...`）不动。

- [ ] **Step 3: 构建并验证文章页未受影响**

Run:
```bash
npx hexo clean && npx hexo generate
```
Expected: 无报错，`INFO  Files generated`。

任选一篇已有文章（如 `public/2026/` 下任一）：
```bash
grep -q "imgPreview" public/2026/*/*/*/*/index.html 2>/dev/null || grep -q "imgPreview" $(find public -name index.html | head -1)
```
Expected: 退出码 0（imgPreview 脚本仍在产物中，证明 partial 被正确引入）。

- [ ] **Step 4: 浏览器核验文章页交互（可选但推荐）**

```bash
npx hexo server
```
打开任一文章页，确认：代码块右上「复制代码」按钮可点击并提示「已复制」；文章图片点击可弹出灯箱、ESC 关闭。与改造前一致。

- [ ] **Step 5: 提交**

```bash
git add themes/comic/layout/_partial/article-scripts.ejs themes/comic/layout/post.ejs
git commit -m "refactor: 抽取文章交互脚本为共享 partial"
```

---

### Task 2: 随笔独立页 layout + 脚手架 + 示例随笔

新建 `essay.ejs`（轻量文章页，复用 Task 1 的 partial）、`scaffolds/essay.md`、两篇示例随笔，验证独立页可渲染且代码复制/灯箱可用。

**Files:**
- Create: `themes/comic/layout/essay.ejs`
- Create: `scaffolds/essay.md`
- Create: `source/essays/essay-kickoff.md`
- Create: `source/essays/essay-with-code.md`

**Interfaces:**
- Consumes: `_partial/article-scripts.ejs`（Task 1）。
- Produces: `source/essays/*.md`（`layout: essay`）会被 Hexo 渲染为 `/essays/<slug>/`；其 `page.path` 以 `essays/` 开头，供 Task 3 列表页过滤。

- [ ] **Step 1: 新建 essay.ejs**

`themes/comic/layout/essay.ejs`：

```ejs
<main class="post-page">
  <h1 class="post-title"><%= page.title %></h1>
  <div class="post-meta">
    <% if (page.date) { %>
      <span><%- date(page.date, config.date_format) %></span>
    <% } %>
  </div>
  <%
    var etags = Array.isArray(page.tags) ? page.tags : [];
  %>
  <% if (etags.length) { %>
    <div class="post-tags">
      <% etags.forEach(function (t) { %>
        <span class="tag-pill">#<%= t %></span>
      <% }); %>
    </div>
  <% } %>

  <article class="post-content essay-content">
    <%- page.content %>
  </article>

  <p class="essay-back"><a href="<%- url_for('/essays/') %>" class="btn btn-cream">← 返回随笔</a></p>
</main>

<%- partial('_partial/article-scripts.ejs') %>
```

说明：用 `.post-content` 类使正文沿用文章排版（标题/代码/表格/引用样式），同时让 Task 1 的 partial 正确选中该 `<article>`。

- [ ] **Step 2: 新建脚手架**

`scaffolds/essay.md`：

```markdown
---
title: {{ title }}
date: {{ date }}
layout: essay
tags:
excerpt:
---
```

- [ ] **Step 3: 新建示例随笔 1（纯文本）**

`source/essays/essay-kickoff.md`：

```markdown
---
title: 随笔开篇
date: 2026-08-30 10:00:00
layout: essay
tags:
  - 日常
excerpt: 给想法一个落脚的地方。
---
小孩子的心思像星空，看得见却看不懂。

于是有了这个栏目，把零散的念头记下来，不求成体系，只求真实。
```

- [ ] **Step 4: 新建示例随笔 2（含代码块，验证复制）**

`source/essays/essay-with-code.md`：

```markdown
---
title: 一段小代码
date: 2026-08-30 11:30:00
layout: essay
tags:
  - 代码
excerpt: 偶尔遇到一段耐人寻味的小代码。
---
今天看到一段 JavaScript，把数组去重写得格外短：

\`\`\`js
const unique = (arr) => [...new Set(arr)];
\`\`\`

短归短，可读性也不差。新语法用对了地方，就是一种美。
```

> 注：实际写入文件时，代码围栏为真实三反引号（本计划中转义仅为排版显示）。

- [ ] **Step 5: 构建并验证独立页产物**

Run:
```bash
npx hexo clean && npx hexo generate
```
Expected: 无报错。

```bash
ls public/essays/essay-kickoff/index.html public/essays/essay-with-code/index.html
```
Expected: 两个文件均存在。

```bash
grep -q "essay-content" public/essays/essay-with-code/index.html
```
Expected: 退出码 0。

- [ ] **Step 6: 浏览器核验独立页交互**

```bash
npx hexo server
```
打开 `http://localhost:4000/essays/essay-with-code/`，确认：标题/日期/标签渲染；代码块有「复制代码」按钮可复制；底部「← 返回随笔」按钮链接到 `/essays/`（此时列表页尚未建，404 正常，Task 3 修复）。

- [ ] **Step 7: 提交**

```bash
git add themes/comic/layout/essay.ejs scaffolds/essay.md source/essays/essay-kickoff.md source/essays/essay-with-code.md
git commit -m "feat: 新增随笔独立页 layout、脚手架与示例随笔"
```

---

### Task 3: 随笔列表页 layout + 样式 + 数据源

新建 `essays.ejs`（时间线 + 内联展开 JS）及其 CSS，新建 `source/essays/index.md`，验证列表能聚合 Task 2 的随笔、点击展开收起。

**Files:**
- Create: `themes/comic/layout/essays.ejs`
- Create: `source/essays/index.md`
- Modify: `themes/comic/source/css/main.css`（追加随笔样式）

**Interfaces:**
- Consumes: `site.pages` 中 `layout === 'essay'` 且 `path` 以 `essays/` 开头的页面（Task 2 产出）。每个页面有 `title`、`date`、`path`、`content`、`excerpt?`、`tags?`。
- Produces: `/essays/` 列表页；每篇随笔卡片可展开内联正文。

- [ ] **Step 1: 新建列表页数据源**

`source/essays/index.md`：

```markdown
---
title: 随笔
description: 随手记下的短想，零散但真实。
layout: essays
---
```

- [ ] **Step 2: 新建 essays.ejs（含内联展开脚本）**

`themes/comic/layout/essays.ejs`：

```ejs
<section class="page-header">
  <div class="page-header-inner">
    <span class="badge">ESSAYS</span>
    <h1 class="page-header-title"><%= page.title || '随笔' %></h1>
    <p class="page-header-desc"><%= page.description || '' %></p>
  </div>
</section>

<%
  var essays = [];
  if (site.pages && site.pages.length) {
    site.pages.each(function (p) {
      if (p.layout === 'essay' && p.path && p.path.indexOf('essays/') === 0) {
        essays.push(p);
      }
    });
  }
  essays.sort(function (a, b) {
    return (b.date ? b.date.valueOf() : 0) - (a.date ? a.date.valueOf() : 0);
  });
%>

<main class="main">
  <div class="main-inner">
    <% if (essays.length === 0) { %>
      <p class="essay-empty">还没有随笔。</p>
    <% } else { %>
      <div class="essay-timeline">
        <% essays.forEach(function (e, i) { %>
          <%
            var d = e.date ? date(e.date, 'YYYY-MM-DD') : '';
            var etags = Array.isArray(e.tags) ? e.tags : [];
            var summary = '';
            if (e.excerpt) {
              summary = strip_html(e.excerpt);
            } else if (e.content) {
              summary = strip_html(e.content).substr(0, 80);
            }
            var over = summary.length >= 80;
            var slugId = 'essay-' + (e.path || String(i)).replace(/[^a-z0-9]/gi, '-');
          %>
          <article class="essay-item<%= i === 0 ? ' is-first' : '' %>" id="<%= slugId %>">
            <div class="essay-head" role="button" tabindex="0" aria-expanded="false">
              <span class="essay-node" aria-hidden="true"></span>
              <span class="essay-date"><%= d %></span>
              <h3 class="essay-title"><%= e.title %></h3>
              <% if (summary) { %><span class="essay-summary"><%= summary %><% if (over) { %>…<% } %></span><% } %>
              <span class="essay-toggle" aria-hidden="true">+</span>
              <a class="essay-permalink" href="<%- url_for(e.path) %>" title="永久链接" onclick="event.stopPropagation();">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"/></svg>
              </a>
            </div>
            <div class="essay-body">
              <div class="essay-body-inner">
                <div class="essay-content post-content"><%- e.content %></div>
                <% if (etags.length) { %>
                  <div class="essay-tags">
                    <% etags.forEach(function (t) { %>
                      <span class="tag-pill">#<%= t %></span>
                    <% }); %>
                  </div>
                <% } %>
              </div>
            </div>
          </article>
        <% }); %>
      </div>
    <% } %>
  </div>
</main>

<script>
(function () {
  var items = document.querySelectorAll('.essay-item');
  if (!items.length) return;
  items.forEach(function (item) {
    var head = item.querySelector('.essay-head');
    if (!head) return;
    function toggle() {
      var open = item.classList.toggle('is-open');
      head.setAttribute('aria-expanded', open ? 'true' : 'false');
      var t = head.querySelector('.essay-toggle');
      if (t) t.textContent = open ? '\u2212' : '+';
    }
    head.addEventListener('click', toggle);
    head.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
    });
  });
})();
</script>
```

- [ ] **Step 3: 在 main.css 末尾追加随笔样式**

在 `themes/comic/source/css/main.css` 末尾追加：

```css

/* ========== Essays Timeline ========== */
.essay-timeline {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.essay-timeline::before {
  content: '';
  position: absolute;
  top: 8px;
  bottom: 8px;
  left: 14px;
  width: 4px;
  background: #1a1a1a;
  border-radius: 2px;
}
@media (min-width: 768px) {
  .essay-timeline::before { left: 18px; }
}

.essay-item {
  position: relative;
  background: #fffef0;
  border: 4px solid #1a1a1a;
  border-radius: 8px;
  box-shadow: 4px 4px 0px 0px #1a1a1a;
  margin-left: 40px;
  transition: box-shadow 0.15s, transform 0.15s;
}
@media (min-width: 768px) {
  .essay-item { margin-left: 56px; }
}
.essay-item.is-open {
  box-shadow: 6px 6px 0px 0px #1a1a1a;
}

.essay-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 20px;
  cursor: pointer;
  flex-wrap: wrap;
}
.essay-head:focus-visible {
  outline: 3px solid #3b82f6;
  outline-offset: 2px;
}

.essay-node {
  position: absolute;
  left: -26px;
  top: 22px;
  width: 16px;
  height: 16px;
  background: #facc15;
  border: 4px solid #1a1a1a;
  border-radius: 50%;
  box-sizing: content-box;
}
@media (min-width: 768px) {
  .essay-node { left: -34px; }
}
.essay-item.is-open .essay-node { background: #ef4444; }

.essay-date {
  font-size: 12px;
  font-weight: 900;
  color: rgba(26, 26, 26, 0.6);
  letter-spacing: 0.08em;
  flex-shrink: 0;
}

.essay-title {
  font-size: 18px;
  line-height: 1.3;
  flex: 1 1 auto;
  min-width: 0;
}
@media (min-width: 768px) {
  .essay-title { font-size: 22px; }
}

.essay-summary {
  flex: 1 1 100%;
  color: rgba(26, 26, 26, 0.7);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.6;
}

.essay-toggle {
  font-size: 18px;
  font-weight: 900;
  color: #1a1a1a;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 2px solid #1a1a1a;
  border-radius: 50%;
  background: #fffef0;
}

.essay-permalink {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: rgba(26, 26, 26, 0.6);
  padding: 4px;
}
.essay-permalink:hover { color: #ef4444; }

.essay-body {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.25s ease;
}
.essay-item.is-open .essay-body {
  grid-template-rows: 1fr;
}
.essay-body-inner {
  overflow: hidden;
  min-height: 0;
}
.essay-item.is-open .essay-body-inner {
  padding: 0 20px 20px;
}
.essay-content.post-content {
  font-size: 15px;
  border-top: 2px dashed rgba(26, 26, 26, 0.2);
  padding-top: 16px;
}
.essay-content.post-content p { margin: 0 0 12px; }
.essay-content.post-content p:last-child { margin-bottom: 0; }
.essay-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 16px;
}
.essay-empty {
  text-align: center;
  color: rgba(26, 26, 26, 0.5);
  font-weight: 700;
  padding: 48px 0;
}
.essay-back { margin-top: 40px; }
```

- [ ] **Step 4: 构建并验证列表页产物**

Run:
```bash
npx hexo clean && npx hexo generate
```
Expected: 无报错。

```bash
ls public/essays/index.html
```
Expected: 存在。

```bash
grep -q "essay-timeline" public/essays/index.html
grep -q "essay-kickoff" public/essays/index.html
grep -q "essay-with-code" public/essays/index.html
```
Expected: 三条均退出码 0（列表页聚合到两篇随笔 + 含时间线容器）。若 `essay-kickoff`/`essay-with-code` 未出现，检查 `site.pages` 过滤条件（`p.layout === 'essay'`、`p.path` 以 `essays/` 开头）。

- [ ] **Step 5: 浏览器核验展开交互**

```bash
npx hexo server
```
打开 `http://localhost:4000/essays/`，确认：
- 顶部 `ESSAYS` 徽标 + 标题「随笔」+ 描述。
- 两条时间线卡片（按日期倒序：`一段小代码` 在上、`随笔开篇` 在下）。
- 默认正文收起（高度 0，仅显示标题/日期/摘要）。
- 点击卡片头部 → 平滑展开正文（含代码块与标签）；`+` 变 `−`；`aria-expanded` 变 `true`。再点击收起。
- 键盘 Tab 聚焦卡片头部，Enter/Space 可展开。
- 点击「永久链接」图标跳转到 `/essays/essay-with-code/` 独立页（Task 2 已建）。
- 移动端窗口宽度下无横向溢出。

- [ ] **Step 6: 提交**

```bash
git add themes/comic/layout/essays.ejs source/essays/index.md themes/comic/source/css/main.css
git commit -m "feat: 新增随笔列表页（时间线 + 内联展开）与样式"
```

---

### Task 4: 导航菜单与高亮

在主题 `menu` 增「随笔」入口，增强 `nav.ejs` 高亮逻辑使其在 `/essays/...` 下正确高亮，且不影响既有菜单。

**Files:**
- Modify: `themes/comic/_config.yml`
- Modify: `themes/comic/layout/_partial/nav.ejs`

**Interfaces:**
- 无新接口。`menu` 项 `随笔: /essays` 经 `url_for` 渲染为导航链接。

- [ ] **Step 1: 增加菜单项**

在 `themes/comic/_config.yml` 的 `menu` 末尾增加 `随笔: /essays`：

```yaml
menu:
  首页: /
  分类: /categories
  标签: /tags
  归档: /archives
  工具: /tools
  随笔: /essays
```

- [ ] **Step 2: 增强 nav.ejs 高亮判断**

将 `themes/comic/layout/_partial/nav.ejs` 中 `<div class="nav-links">` 内的循环改为：

```ejs
    <div class="nav-links">
      <% for (var key in theme.menu) { %>
        <%
          var mp = theme.menu[key];
          var isActive = (page.path === mp)
            || (mp === '/' && (page.path === 'index.html' || page.path === ''))
            || (mp !== '/' && ('/' + page.path).indexOf(mp + '/') === 0);
        %>
        <a href="<%- url_for(mp) %>" class="<%= isActive ? 'active' : '' %>"><%= key %></a>
      <% } %>
    </div>
```

逻辑说明：根菜单 `/` 仅在首页精确命中；非根菜单 `/x` 当 `page.path` 去前导斜杠后以 `x/` 开头时高亮。`随笔`、`工具`、`分类` 等子页面均会正确高亮，文章页不会误高亮。

- [ ] **Step 3: 构建并验证导航产物**

Run:
```bash
npx hexo clean && npx hexo generate
```
Expected: 无报错。

```bash
grep -q "随笔" public/essays/index.html
```
Expected: 退出码 0（导航出现「随笔」）。注：`public/essays/index.html` 含整页（含 nav）。

```bash
grep -o "class=\"active\"" public/essays/index.html | wc -l
```
Expected: `1`（仅「随笔」一项高亮）。

- [ ] **Step 4: 浏览器核验高亮**

```bash
npx hexo server
```
逐页确认导航高亮：
- `/essays/` 与 `/essays/essay-with-code/`：「随笔」高亮。
- `/`：「首页」高亮。
- `/tools/`：「工具」高亮。
- 任一文章页：无菜单项误高亮（除非本就在分类/标签页下）。

- [ ] **Step 5: 提交**

```bash
git add themes/comic/_config.yml themes/comic/layout/_partial/nav.ejs
git commit -m "feat: 导航新增随笔入口并增强子路径高亮"
```

---

### Task 5: 全量构建与回归核验

最终整体构建，核验随笔隔离性（不进首页/归档/分类/标签）与端到端体验。

**Files:** 无（仅验证）。

- [ ] **Step 1: 全量构建**

Run:
```bash
npx hexo clean && npx hexo generate
```
Expected: 无报错，`INFO  Files generated`。

- [ ] **Step 2: 核验随笔不出现在技术 feed**

```bash
grep -q "essay-kickoff" public/index.html || echo "OK: 首页无随笔"
grep -rq "essay-kickoff" public/archives/ || echo "OK: 归档无随笔"
grep -rq "essay-kickoff" public/categories/ || echo "OK: 分类无随笔"
grep -rq "essay-kickoff" public/tags/ || echo "OK: 标签无随笔"
```
Expected: 四条均打印 `OK: ...`（随笔仅存在于 `/essays/`）。若某条失败，说明随笔被当作 post 处理——检查文件确在 `source/essays/` 而非 `source/_posts/`，且 `layout: essay`。

- [ ] **Step 3: 核验随笔产物完整**

```bash
ls public/essays/index.html public/essays/essay-kickoff/index.html public/essays/essay-with-code/index.html
```
Expected: 三者均存在。

- [ ] **Step 4: 浏览器端到端核验**

```bash
npx hexo server
```
走查：
1. 首页导航点「随笔」→ 列表页，时间线两条，展开/收起正常。
2. 永久链接图标 → 独立页，代码可复制、图片可灯箱（如有），「← 返回随笔」回到列表。
3. 首页/归档/分类/标签均看不到随笔。
4. 移动端布局正常。

- [ ] **Step 5: 收尾**

如示例随笔内容想保留为首篇则保留；否则可替换为真实内容后重新提交。最后确认工作区干净：

```bash
git status --short
```
Expected: 无遗漏未提交文件（`loader_shot.png` 等与本任务无关的历史未跟踪文件可忽略）。

---

## Self-Review（已执行）

- **Spec 覆盖**：隔离（Task 5 Step 2）、列表+内联展开（Task 3）、独立页（Task 2）、导航（Task 4）、样式（Task 3 Step 3）、脚手架/写作流（Task 2 Step 2）、验证（Task 5）——设计文档各节均有对应任务。
- **占位符扫描**：无 TBD/TODO；所有代码步骤均含完整代码。
- **类型/命名一致性**：partial 名 `_partial/article-scripts.ejs` 在 Task 1/2 一致；类名 `.essay-*`、`.post-content essay-content` 在各任务一致；随笔 `layout: essay`、列表 `layout: essays` 命名区分明确。
- **已知取舍**：列表页展开内容不挂载代码复制/图片灯箱（独立页才有），符合「列表内展开为主、独立页为补充」的设计；如需列表内复制，后续可把 partial 改为按元素增强的函数化版本。
```
