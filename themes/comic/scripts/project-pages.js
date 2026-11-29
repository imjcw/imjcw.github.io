/*
 * 为 source/_data/projects.yml 里的每个项目生成详情页 /projects/<name>/，
 * 内容是本地缓存的 README（由根目录 sync-readmes.js 同步，随仓库提交）。
 * 支持多语言变体（如 README.zh-CN.md -> <name>.zh-cn.md），全部语言在构建期
 * 预渲染，详情页提供语言切换；缓存缺失或为空时，页面走「暂无 README」兜底。
 */

'use strict';

var fs = require('fs');
var path = require('path');

// themes/comic/scripts -> 博客根目录
var CACHE_DIR = path.join(__dirname, '..', '..', '..', 'source', '_data', 'readmes');

// 语言标签 -> 展示名；未知标签回退为大写标签
var LANG_LABELS = {
  zh: '中文',
  'zh-cn': '中文',
  'zh-hans': '中文',
  'zh-hant': '繁體中文',
  en: 'English',
};

// 排序权重：中文（简体优先）最前，英文次之，其余按标签
function langScore(lang) {
  if (lang === 'zh-cn') return 0;
  if (lang === 'zh' || lang === 'zh-hans') return 1;
  if (lang === 'zh-hant') return 2;
  if (lang === 'en') return 3;
  return 4;
}

// 主 README 的语言文件名里看不出来，用 CJK 字符占比粗判
function detectChinese(md) {
  var cjk = (md.match(/[\u4e00-\u9fff]/g) || []).length;
  var latin = (md.match(/[a-zA-Z]/g) || []).length;
  if (cjk + latin === 0) return false;
  return cjk / (cjk + latin) > 0.15;
}

function listCachedReadmes(name) {
  var re = new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:\\.([a-zA-Z0-9-]+))?\\.md$');
  var out = [];
  try {
    fs.readdirSync(CACHE_DIR).forEach(function (f) {
      var m = f.match(re);
      if (m) out.push({ tag: (m[1] || 'default').toLowerCase(), file: f });
    });
  } catch (err) {
    /* 缓存目录不存在 */
  }
  return out;
}

function loadReadme(file) {
  try {
    var md = fs.readFileSync(path.join(CACHE_DIR, file), 'utf8');
    return md.trim() ? md : null;
  } catch (err) {
    return null;
  }
}

// README 里的相对路径图片/链接指向仓库文件，改写成 GitHub 绝对地址
function absolutize(html, repo) {
  var rawBase = 'https://raw.githubusercontent.com/' + repo + '/HEAD/';
  var blobBase = 'https://github.com/' + repo + '/blob/HEAD/';
  return html
    .replace(/src="(?!https?:|#|\/|data:)([^"]+)"/g, function (m, p) {
      return 'src="' + rawBase + encodeURI(p) + '"';
    })
    .replace(/href="(?!https?:|#|\/|mailto:)([^"]+)"/g, function (m, p) {
      return 'href="' + blobBase + encodeURI(p) + '"';
    });
}

function parseRepo(link) {
  var m = String(link || '').match(/github\.com\/([^/]+)\/([^/#?]+)/);
  return m ? m[1] + '/' + m[2].replace(/\.git$/, '') : null;
}

function renderReadme(md) {
  // 先走 Hexo 的 before_post_render 过滤器（backtick_code_block），
  // 让 ``` 代码块得到与文章一致的 figure.highlight 结构和样式
  var preprocessed = hexo.extend.filter.execSync(
    'before_post_render',
    { content: md },
    { context: hexo }
  );
  return hexo.render.renderSync({
    text: (preprocessed && preprocessed.content) || md,
    engine: 'markdown',
  });
}

function normalizeMd(md) {
  return md.replace(/\r\n/g, '\n').trim();
}

hexo.extend.generator.register('project-pages', function (locals) {
  var projects = (locals.data && locals.data.projects) || [];
  var routes = [];

  projects.forEach(function (p) {
    var repo = parseRepo(p.link);
    var readmes = [];

    // 先收集并去重：主 README 与某个语言变体内容完全一致时（仓库同时存在
    // 中文 README.md 和 README.zh-CN.md 的情形），丢弃 default 条目，
    // 避免出现两个内容相同、标签相同的语言项
    var entries = [];
    listCachedReadmes(p.name).forEach(function (entry) {
      var md = loadReadme(entry.file);
      if (!md) return;
      entries.push({
        tag: entry.tag,
        md: md,
        lang: entry.tag === 'default' ? (detectChinese(md) ? 'zh-cn' : 'en') : entry.tag,
      });
    });

    var normDefault = null;
    entries.forEach(function (e) {
      if (e.tag === 'default') normDefault = normalizeMd(e.md);
    });
    entries = entries.filter(function (e) {
      if (e.tag !== 'default') return true;
      var duplicated = entries.some(function (o) {
        return o.tag !== 'default' && normalizeMd(o.md) === normDefault;
      });
      if (duplicated) {
        hexo.log.info('project-pages: %s 的主 README 与语言变体内容相同，跳过重复项', p.name);
      }
      return !duplicated;
    });

    entries.forEach(function (entry) {
      var label = LANG_LABELS[entry.lang] || entry.lang.toUpperCase();
      var html = null;
      try {
        html = renderReadme(entry.md);
        if (repo) html = absolutize(html, repo);
      } catch (err) {
        hexo.log.warn('project-pages: 渲染 %s/%s 失败：%s', p.name, entry.tag, err.message);
        return;
      }

      readmes.push({
        key: entry.tag,
        lang: entry.lang,
        label: label,
        html: html,
      });
    });

    // 中文（简体）优先，其余按语言权重 + 标签字母序；default 排同分末位
    readmes.sort(function (a, b) {
      var s = langScore(a.lang) - langScore(b.lang);
      if (s !== 0) return s;
      if (a.key === 'default') return 1;
      if (b.key === 'default') return -1;
      return a.key < b.key ? -1 : 1;
    });

    routes.push({
      path: 'projects/' + p.name + '/index.html',
      layout: 'project',
      data: {
        title: p.name,
        description: p.desc || '',
        project: p,
        readmes: readmes,
        readmeHtml: readmes.length ? readmes[0].html : null,
      },
    });
  });

  return routes;
});
