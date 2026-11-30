/*
 * 同步 nico-buddy 项目的 README 到本地缓存（支持多语言变体）。
 *
 * 用法：node sync-readmes.js   （或 npm run sync-readmes）
 *
 * 流程：读取 source/_data/projects.yml -> 列出各仓库根目录的 readme* 文件 ->
 * 逐个拉取（API 优先，raw 兜底）-> 写入 source/_data/readmes/：
 *   README.md            -> <name>.md
 *   README.zh-CN.md      -> <name>.zh-cn.md   （语言标签小写化）
 * 仓库里已删除的变体会连同缓存一起清理，脚本可重复执行。
 * Hexo 构建时由 themes/comic/scripts/project-pages.js 读取这些缓存渲染详情页，
 * 因此缓存文件随博客仓库一起提交，CI 不需要访问 GitHub。
 *
 * 可选环境变量 GITHUB_TOKEN：提高 GitHub API 限额。
 */

'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const DATA_FILE = path.join(__dirname, 'source', '_data', 'projects.yml');
const OUT_DIR = path.join(__dirname, 'source', '_data', 'readmes');

// README.md -> { file: 'README.md', lang: null }；README.zh-CN.md -> lang: 'zh-cn'
const R_README = /^(readme)(?:[._-]([a-z0-9-]+))?\.(md|markdown|mdown)$/i;

function parseRepo(link) {
  const m = String(link || '').match(/github\.com\/([^/]+)\/([^/#?]+)/);
  return m ? { owner: m[1], repo: m[2].replace(/\.git$/, '') } : null;
}

async function fetchJson(url, headers) {
  const res = await fetch(url, { headers, redirect: 'follow' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function fetchText(url, headers) {
  const res = await fetch(url, { headers, redirect: 'follow' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.text();
}

async function listRepoReadmes(repo, headers) {
  const items = await fetchJson(
    `https://api.github.com/repos/${repo.owner}/${repo.repo}/contents/`,
    headers
  );
  if (!Array.isArray(items)) throw new Error('contents 响应异常');
  return items
    .filter((i) => i.type === 'file' && R_README.test(i.name))
    .map((i) => {
      const m = i.name.match(R_README);
      return { file: i.name, lang: m[2] ? m[2].toLowerCase() : null };
    });
}

async function fetchReadmeFile(repo, file, headers) {
  // API 优先（跟随默认分支），raw 兜底
  try {
    return await fetchText(
      `https://api.github.com/repos/${repo.owner}/${repo.repo}/contents/${encodeURIComponent(file)}`,
      Object.assign({ Accept: 'application/vnd.github.raw+json' }, headers)
    );
  } catch (err) {
    return await fetchText(
      `https://raw.githubusercontent.com/${repo.owner}/${repo.repo}/HEAD/${file}`
    );
  }
}

function cachePath(name, lang) {
  return path.join(OUT_DIR, lang ? `${name}.${lang}.md` : `${name}.md`);
}

// 上游 README 模板偶发漏填占位符，正文里会留下 `undefined`：
//   CLI `undefined` 随 plugin 包分发… / The `undefined` CLI ships…
//   …附带 `undefined` skill… / The `undefined` skill is bundled…
// 用项目的 cmd 和 buddy-kit 安装名补上，避免脏文案进站点。上游修好后这里自然空转。
function fillPlaceholder(content, project) {
  if (content.indexOf('`undefined`') === -1) return content;
  const cmd = project.cmd || project.name;
  const install = content.match(/buddy-kit install ([A-Za-z0-9._-]+)@/);
  const skill = (install ? install[1] : project.name) + '-playbook';
  return content
    .replace(/CLI `undefined`/g, 'CLI `' + cmd + '`')
    .replace(/`undefined` CLI/g, '`' + cmd + '` CLI')
    .replace(/`undefined` skill/g, '`' + skill + '` skill');
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 写入前清掉同名但大小写不同的旧文件（Windows 文件系统大小写不敏感，
// 不清理的话写入会复用旧文件名，cleanStale 的精确比较会误删）
function removeCaseVariants(basename) {
  const lower = basename.toLowerCase();
  for (const f of fs.readdirSync(OUT_DIR)) {
    if (f.toLowerCase() === lower && f !== basename) {
      fs.unlinkSync(path.join(OUT_DIR, f));
      console.log(`[clean] ${f}: 统一为规范文件名 ${basename}`);
    }
  }
}

// 删除该项目在仓库里已不存在的缓存文件（含陈旧语言变体）。
// keepFiles 与目录内容都按小写比较：Windows 上大小写变体是同一个文件。
function cleanStale(name, keepFiles) {
  const re = new RegExp(`^${escapeRe(name)}(?:\\.[a-zA-Z0-9-]+)?\\.md$`, 'i');
  const keepLower = new Set([...keepFiles].map((f) => f.toLowerCase()));
  for (const f of fs.readdirSync(OUT_DIR)) {
    if (re.test(f) && !keepLower.has(f.toLowerCase())) {
      fs.unlinkSync(path.join(OUT_DIR, f));
      console.log(`[clean] ${f}: 仓库里已不存在，删除陈旧缓存`);
    }
  }
}

async function main() {
  const projects = yaml.load(fs.readFileSync(DATA_FILE, 'utf8'));
  if (!Array.isArray(projects) || !projects.length) {
    console.error('projects.yml 为空或格式不对，没有可同步的项目。');
    process.exit(1);
  }

  const headers = { 'User-Agent': 'imjcw-blog-readme-sync' };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });

  let saved = 0;
  for (const p of projects) {
    const repo = parseRepo(p.link);
    if (!repo) {
      console.warn(`[skip] ${p.name}: link 不是 GitHub 仓库地址`);
      continue;
    }

    let readmes;
    try {
      readmes = await listRepoReadmes(repo, headers);
    } catch (err) {
      console.warn(`[skip] ${p.name}: 列仓库根目录失败（${err.message}）`);
      continue;
    }

    if (!readmes.length) {
      cleanStale(p.name, new Set());
      console.warn(`[skip] ${p.name}: 仓库里没有 README`);
      continue;
    }

    const keep = new Set();
    for (const { file, lang } of readmes) {
      try {
        const raw = await fetchReadmeFile(repo, file, headers);
        if (!raw.trim()) {
          console.warn(`[skip] ${p.name}/${file}: 空文件`);
          continue;
        }
        const content = fillPlaceholder(raw, p);
        if (content !== raw) {
          console.log(`[fix]  ${p.name}/${file}: 补齐 undefined 占位符`);
        }
        const dest = cachePath(p.name, lang);
        removeCaseVariants(path.basename(dest));
        fs.writeFileSync(dest, content, 'utf8');
        keep.add(path.basename(dest));
        saved++;
        console.log(`[ok]   ${p.name}${lang ? ` (${lang})` : ''}: ${(content.length / 1024).toFixed(1)} KB <- ${file}`);
      } catch (err) {
        console.warn(`[skip] ${p.name}/${file}: 拉取失败（${err.message}）`);
      }
    }

    cleanStale(p.name, keep);
  }

  console.log(`\nDone. 共写入 ${saved} 个 README 缓存 -> ${path.relative(__dirname, OUT_DIR)}`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { fillPlaceholder };
