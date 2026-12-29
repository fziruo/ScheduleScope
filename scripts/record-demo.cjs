'use strict';

// Optional documentation tool. See docs/publishing.md for the isolated setup.
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
const tool = createRequire(path.join(root, 'dist/demo-tools/package.json'));
const { chromium } = tool('playwright');
const sharp = tool('sharp');

const width = 1120, height = 740;
const viewport = { width, height };
const file = pathToFileURL(path.join(root, 'dist/pages/index.html')).href;

async function record(browser) {
  const page = await browser.newPage({viewport, reducedMotion: 'reduce', colorScheme: 'light'});
  page.setDefaultTimeout(6000);
  const errors = [], frames = [], delay = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    if (route.request().url() === file) return route.continue();
    errors.push('Unexpected request while recording');
    return route.abort();
  });
  await page.goto(file);
  await page.locator('.dy-hero').waitFor();
  assert.equal(page.url(), file + '#dynamic');
  assert.match(await page.locator('.dy-pair').innerText(), /SAND[\s\S]*EGRET/);

  // Captions and pointer are separate from the unmodified application panels.
  await page.addStyleTag({ content: `
    html,body {scroll-behavior:auto!important}
    body {padding-bottom:180px}
    body[data-shot="overview"] .dy-diffs,
    body[data-shot="detail"] .dy-board {visibility:hidden}
    #subtitle,#pointer {position:fixed;z-index:10000;pointer-events:none}
    #subtitle {inset:0 0 auto;display:flex;gap:16px;align-items:center;height:64px;
      background:#10213b;color:#fff;padding:0 25px;font:600 21px Arial,sans-serif}
    #subtitle img {width:32px;height:32px}
    #subtitle strong {margin-left:-7px;letter-spacing:-.6px}
    #subtitle span {border-left:1px solid #536581;margin-left:6px;padding-left:24px}
    #subtitle i {margin-left:auto;font:600 15px Arial,sans-serif;letter-spacing:2px;color:#a1cbff}
    #pointer {width:27px;height:33px;filter:drop-shadow(0 2px 2px #07224b66)}
    #pointer.press::before {content:"";position:absolute;left:-21px;top:-21px;
      width:44px;height:44px;border:3px solid #1765ee;border-radius:50%;background:#81b1ff55}
  `});
  await page.evaluate(() => {
    const header = document.createElement('div');
    header.id = 'subtitle';
    header.innerHTML = '<img><strong>ScheduleScope</strong><span></span><i></i>';
    header.querySelector('img').src = document.querySelector('link[rel=icon]').href;
    const pointer = document.createElement('div');
    pointer.id = 'pointer';
    pointer.innerHTML = `<svg viewBox="0 0 30 36"><path fill="#10213b" stroke="white"
      stroke-width="2" stroke-linejoin="round" d="M2 2L25 19H14L20 31L14 34L9 21L2 28Z"/></svg>`;
    document.body.append(header, pointer);
  });
  async function scene(selector, step, caption, top = 78) {
    await page.locator(selector).evaluate((element, { step, caption, top }) => {
      window.scrollBy(0, element.getBoundingClientRect().top - top);
      document.body.dataset.shot = step <= 2 ? 'overview' : 'detail';
      document.querySelector('#subtitle span').textContent = caption;
      document.querySelector('#subtitle i').textContent = `0${step} / 04`;
    }, { step, caption, top });
  }
  async function center(selector) {
    const box = await page.locator(selector).boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
  }
  async function frame([x, y], ms, press = false) {
    await page.mouse.move(x, y);
    await page.evaluate(({x, y, press}) => {
      const pointer = document.querySelector('#pointer');
      pointer.classList.toggle('press', press);
      pointer.style.left = `${Math.round(x)}px`;
      pointer.style.top = `${Math.round(y)}px`;
    }, {x, y, press});
    const png = await page.screenshot({animations:'disabled'});
    frames.push(await sharp(png).removeAlpha().raw().toBuffer());
    delay.push(ms);
  }
  async function choose(from, selector) {
    const to = await center(selector);
    for (let i = 1; i <= 7; i++) {
      const t = (1 - Math.cos(Math.PI * i / 7)) / 2;
      await frame(to.map((value, j) => from[j] + (value - from[j]) * t), 70);
    }
    await frame(to, 180, true);
    await page.mouse.click(...to);
    return to;
  }

  await scene('.dy-hero', 1, 'Swap SAND for EGRET   ·   Free the infrared aircraft');
  const start = await center('.dy-pair > div:last-child');
  await frame(start, 1950);
  const run = await choose(start, '[data-dy="sample"]');
  const kpi = await page.locator('.dy-kpi').innerText();
  assert.match(kpi, /212\D+241\D+23\D+24\D+27\D+26/);
  await scene('.dy-hero', 2, 'Score 212 → 241   ·   One more on-time delivery, one fewer product');
  await frame(run, 2700);

  const egret = '.ss-ef-row[data-focus="EGRET"]';
  const marsh = '.ss-ef-row[data-focus="MARSH"]';
  await scene('.dy-diffs', 3, 'EGRET gains 22 points   ·   Its product arrives at minute 11', 88);
  assert.match(await page.locator(egret).innerText(), /\+22/);
  assert.match(await page.locator(marsh).innerText(), /−18/);
  assert.match(await page.locator('.ss-ef-lists').innerText(), /交付 11 min/);
  const gain = await center(egret);
  await frame(gain, 2450);
  const loss = await choose(gain, marsh);
  assert.equal(await page.locator(marsh).getAttribute('aria-pressed'), 'true');
  await scene('.dy-diffs', 4, 'MARSH loses 18 points   ·   The new plan skips this target', 88);
  await frame(loss, 2650);
  assert.deepEqual(errors, []);

  const raw = {width, height:height * frames.length, channels:3, pageHeight:height};
  const out = path.join(root, 'docs/dynamic-demo.gif');
  const info = await sharp(Buffer.concat(frames), {raw})
    .gif({delay, loop:0, colours:192, dither:0, effort:4, interFrameMaxError:3}).toFile(out);
  const meta = await sharp(out, {animated:true}).metadata();
  assert.equal(meta.pages, frames.length);
  assert.equal(meta.pageHeight, height);
  console.log(`Recorded ${meta.pages} frames at ${width}×${height}, ${info.size} bytes`);
}

(async () => {
  const executablePath = process.env.SCOPE_BROWSER || undefined;
  const browser = await chromium.launch({executablePath, headless:true});
  try { await record(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
