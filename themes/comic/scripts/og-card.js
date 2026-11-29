/*
 * Build-time OG share card generator (CJS).
 * Collects post meta during after_post_render, then on generateBefore
 * delegates Chromium/puppeteer work to og-render.mjs (separate ESM child,
 * same pattern as mermaid-build.js) and keeps PNG buffers in memory.
 *
 * A hexo generator exposes each card at /og/<slug>-<hash>.png,
 * plus a site-wide /og/default.png for the homepage.
 * PNGs are cached in node_modules/.cache/og-cards keyed by content hash,
 * so unchanged posts skip re-rendering.
 */
'use strict';

var path = require('path');
var fs = require('fs');
var crypto = require('crypto');
var cp = require('child_process');

var RENDERER = path.resolve(__dirname, '..', 'og-render.mjs');
var CACHE_DIR = path.join(process.cwd(), 'node_modules', '.cache', 'og-cards');

var jobs = [];
var cards = {}; // "<name>" -> Buffer

function contentHash(text) {
  return crypto.createHash('sha1').update(String(text), 'utf8').digest('hex').slice(0, 10);
}

hexo.extend.filter.register('after_post_render', function (data) {
  if (data.layout !== 'post' || !data.title || !data.path) return data;

  var tags = [];
  if (data.tags && data.tags.length) {
    data.tags.toArray().slice(0, 3).forEach(function (t) { tags.push(t.name); });
  }
  var category = '';
  if (data.categories && data.categories.length) {
    category = data.categories.toArray()[0].name;
  }

  var date = data.date ? data.date.format('YYYY-MM-DD') : '';
  var name = ogBasename(data.path) + '-' + contentHash(data.title + '|' + date);

  data.ogCard = name;
  jobs.push({ name: name, title: data.title, date: date, tags: tags, category: category });
  return data;
});

function ogBasename(dataPath) {
  var segs = String(dataPath || '').split('/').filter(Boolean);
  if (segs.length && segs[segs.length - 1] === 'index.html') segs.pop();
  return segs.length ? String(segs[segs.length - 1]) : 'post';
}

function renderPending() {
  // Homepage default card: site title as headline, description as subtitle.
  jobs.push({
    name: 'default',
    title: hexo.config.title || hexo.config.subtitle || 'IMJCW',
    date: '',
    tags: [],
    category: hexo.config.description || ''
  });

  if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });

  var pending = [];
  jobs.forEach(function (job) {
    var key = contentHash(JSON.stringify(job));
    var cached = path.join(CACHE_DIR, key + '.png');
    if (fs.existsSync(cached)) {
      cards[job.name] = fs.readFileSync(cached);
    } else {
      pending.push({ job: job, key: key });
    }
  });
  jobs = [];

  if (pending.length) {
    hexo.log.info('og-card: rendering ' + pending.length + ' card(s) via puppeteer');
    var stdin = pending.map(function (p) { return JSON.stringify(p.job); }).join('\n');
    var out = cp.spawnSync('node', [RENDERER], {
      input: stdin,
      encoding: 'utf-8',
      timeout: 300000,
      maxBuffer: 1024 * 1024 * 256
    });

    if (out.error) {
      hexo.log.error('og-card: failed to spawn renderer: ' + out.error.message);
      return;
    }

    var rendered = (out.stdout || '').trim().split(/\r?\n/).filter(Boolean);
    for (var i = 0; i < pending.length; i++) {
      var p = pending[i];
      try {
        var parsed = i < rendered.length ? JSON.parse(rendered[i]) : null;
        if (!parsed || parsed.err) throw new Error(parsed && parsed.err ? parsed.err : 'no result');
        if (!parsed.png) throw new Error('no png in renderer output');
        var buf = Buffer.from(parsed.png, 'base64');
        cards[p.job.name] = buf;
        fs.writeFileSync(path.join(CACHE_DIR, p.key + '.png'), buf);
      } catch (e) {
        hexo.log.warn('og-card: "' + (p.job.title || p.job.name) + '" failed: ' + e.message);
      }
    }
    if (out.stderr) hexo.log.warn('og-card: renderer stderr: ' + out.stderr);
  }
}

hexo.extend.filter.register('before_generate', function () {
  try { renderPending(); } catch (e) {
    hexo.log.error('og-card: unexpected failure: ' + e.message);
  }
});

hexo.extend.generator.register('og-cards', function () {
  return Object.keys(cards).map(function (name) {
    return { path: 'og/' + name + '.png', data: cards[name] };
  });
});
