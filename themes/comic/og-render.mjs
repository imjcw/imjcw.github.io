#!/usr/bin/env node
/*
 * Standalone ESM OG card renderer: reads one JSON line per card on stdin,
 * screenshots each with a single puppeteer (Chromium) instance,
 * writes one JSON line per card on stdout: {"png": "<base64png>"}.
 *
 * Card visual: the blog's comic style — cream paper, thick black border,
 * hard offset shadow, yellow badges. 1200x630 (standard OG size).
 */

import puppeteer from 'puppeteer';

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function makeCardHtml(card) {
  const title = escapeHtml(card.title || '');
  const date = escapeHtml(card.date || '');
  const category = escapeHtml(card.category || '');
  const site = escapeHtml(card.site || 'imjcw.com');
  const tags = (card.tags || [])
    .map((t) => `<span class="tag">#${escapeHtml(t)}</span>`)
    .join('');
  const subtitle = category
    ? `<div class="subtitle">${escapeHtml(category)}</div>`
    : '';

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body {
  width: 1200px; height: 630px;
  background: #fffef0;
  font-family: 'Noto Sans CJK SC', 'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC', sans-serif;
  display: flex; align-items: center; justify-content: center;
  position: relative; overflow: hidden;
}
.spark { position: absolute; color: #1a1a1a; opacity: 0.14; font-weight: 900; }
.card {
  width: 1056px; height: 510px;
  background: #fffef0;
  border: 8px solid #1a1a1a;
  border-radius: 24px;
  box-shadow: 12px 12px 0 #1a1a1a;
  padding: 52px 56px;
  display: flex; flex-direction: column;
  position: relative;
}
.top { display: flex; align-items: center; gap: 16px; }
.badge {
  background: #facc15; border: 3px solid #1a1a1a; border-radius: 8px;
  padding: 6px 16px; font-weight: 900; font-size: 24px; color: #1a1a1a;
}
.date { font-weight: 700; font-size: 22px; color: rgba(26, 26, 26, 0.55); }
.title {
  margin-top: 34px; flex: 1;
  font-size: 58px; font-weight: 900; line-height: 1.4; color: #1a1a1a;
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical;
  overflow: hidden;
}
.subtitle {
  margin-top: 14px;
  font-size: 26px; font-weight: 700; color: rgba(26, 26, 26, 0.6);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.bottom { display: flex; align-items: flex-end; justify-content: space-between; }
.tags { display: flex; gap: 10px; flex-wrap: wrap; }
.tag {
  background: #facc15; border: 3px solid #1a1a1a; border-radius: 6px;
  padding: 3px 14px; font-weight: 900; font-size: 21px; color: #1a1a1a;
}
.site { font-weight: 900; font-size: 24px; color: rgba(26, 26, 26, 0.75); }
</style></head><body>
<span class="spark" style="top: 26px; left: 44px; font-size: 44px;">✦</span>
<span class="spark" style="top: 40px; right: 60px; font-size: 28px;">✧</span>
<span class="spark" style="bottom: 30px; left: 90px; font-size: 30px;">✧</span>
<span class="spark" style="bottom: 44px; right: 40px; font-size: 42px;">✦</span>
<div class="card">
  <div class="top"><span class="badge">IMJCW 小站</span>${date ? `<span class="date">${date}</span>` : ''}</div>
  <div class="title">${title}</div>
  ${subtitle}
  <div class="bottom">
    <div class="tags">${tags}</div>
    <span class="site">${site}</span>
  </div>
</div>
</body></html>`;
}

async function renderOne(browser, card) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
  try {
    await page.setContent(makeCardHtml(card), { waitUntil: 'load' });
    const buf = await page.screenshot({ type: 'png' });
    return { png: buf.toString('base64') };
  } finally {
    await page.close();
  }
}

async function main() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf-8');
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  const out = [];

  if (lines.length === 0) process.exit(0);

  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  try {
    for (const line of lines) {
      try {
        const card = JSON.parse(line);
        const result = await renderOne(browser, card);
        out.push(JSON.stringify(result));
      } catch (e) {
        out.push(JSON.stringify({ err: e.message }));
      }
    }
  } finally {
    await browser.close();
  }

  process.stdout.write(out.join('\n') + '\n');
}

main().catch((e) => {
  process.stderr.write('og-render FATAL: ' + e.message + '\n');
  process.exit(1);
});
