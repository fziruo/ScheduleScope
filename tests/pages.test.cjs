'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { stagePages } = require('../scripts/pages.cjs');

const build = '<!doctype html><head><style>body{margin:0}</style></head><body><script>demo()</script></body>';

function fixture(t) {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'schedulescope-pages-'));
  t.after(() => fs.rmSync(dist, { recursive: true, force: true }));
  const source = path.join(dist, 'ScheduleScope.html');
  fs.writeFileSync(source, build);
  return { dist, source, site: path.join(dist, 'pages') };
}

test('Pages contains just one offline file and keeps explicit routes', t => {
  const { dist, source, site } = fixture(t);
  fs.writeFileSync(path.join(dist, 'other.zip'), 'unrelated');
  fs.mkdirSync(path.join(dist, 'adapters'));
  const index = stagePages(dist);
  assert.equal(index, path.join(site, 'index.html'));
  assert.deepEqual(fs.readdirSync(site), ['index.html']);
  assert.equal(fs.readFileSync(source, 'utf8'), build);

  const html = fs.readFileSync(index, 'utf8');
  const bootstrap = html.match(/<script>(.*?)<\/script>/)[1];
  const routes = [];
  const history = { replaceState: (_, __, route) => routes.push(route) };
  for (const hash of ['', '#catalog', '#lab=compute', '#dynamic']) {
    vm.runInNewContext(bootstrap, { location: { hash }, history });
  }
  assert.deepEqual(routes, ['#dynamic']);

  fs.writeFileSync(source, build.replace('demo()', 'updated()'));
  stagePages(dist);
  assert.match(fs.readFileSync(index, 'utf8'), /updated\(\)/);
});

test('Pages rejects a missing build and unbundled resources', t => {
  const { dist, source, site } = fixture(t);
  fs.writeFileSync(source, build.replace('</head>', '<script defer src="app.js"></script></head>'));
  assert.throws(() => stagePages(dist), /standalone/);
  fs.unlinkSync(source);
  assert.throws(() => stagePages(dist), /npm run build/);
  assert.equal(fs.existsSync(site), false);
});

test('Pages refuses stale entries and leaves unrelated content untouched', t => {
  const { dist, site } = fixture(t);
  fs.mkdirSync(site);
  const index = path.join(site, 'index.html');
  fs.writeFileSync(index, 'unrelated');
  assert.throws(() => stagePages(dist), /unrelated/);
  fs.writeFileSync(path.join(site, '.env'), 'unrelated');
  assert.throws(() => stagePages(dist), /empty/);
  assert.equal(fs.readFileSync(index, 'utf8'), 'unrelated');
});

test('Pages refuses a directory link even if the destination is empty', t => {
  const { dist, site } = fixture(t);
  const elsewhere = path.join(dist, 'other');
  fs.mkdirSync(elsewhere);
  fs.symlinkSync(elsewhere, site, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => stagePages(dist), /empty/);
  assert.deepEqual(fs.readdirSync(elsewhere), []);
});
