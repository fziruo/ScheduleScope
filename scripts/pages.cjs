'use strict';

const fs = require('node:fs');
const path = require('node:path');

const entry = `<!-- ScheduleScope Pages -->
<script>if (!location.hash) history.replaceState(null, '', '#dynamic')</script>`;

function stagePages(dist) {
  const source = path.join(dist, 'ScheduleScope.html');
  const site = path.join(dist, 'pages');
  const target = path.join(site, 'index.html');
  if (!fs.lstatSync(dist, { throwIfNoEntry: false })?.isDirectory() ||
      !fs.lstatSync(source, { throwIfNoEntry: false })?.isFile()) {
    throw new Error('Run npm run build first to generate dist/ScheduleScope.html.');
  }

  const html = fs.readFileSync(source, 'utf8');
  if (!html.includes('</head>') || !html.includes('<style>') || !html.includes('<script>') ||
      /<script\b[^>]*\bsrc\s*=|<link\b[^>]*\brel=["']stylesheet["']/i.test(html)) {
    throw new Error('Expected a standalone build with embedded styles and scripts.');
  }

  // The upload action archives an entire directory. Never merge in other files
  // or follow a link to an existing site, even when running the script locally.
  const previous = fs.lstatSync(site, { throwIfNoEntry: false });
  if (!previous) {
    fs.mkdirSync(site);
  } else if (!previous.isDirectory() || fs.readdirSync(site).some(name => name !== 'index.html')) {
    throw new Error('Use an empty dist/pages directory for the demo.');
  }
  const index = fs.lstatSync(target, { throwIfNoEntry: false });
  if (index && (!index.isFile() || index.nlink !== 1 || !fs.readFileSync(target, 'utf8').includes(entry))) {
    throw new Error('Refusing to replace an unrelated dist/pages/index.html.');
  }

  fs.writeFileSync(target, html.replace('</head>', entry + '\n</head>'));
  return target;
}

if (require.main === module) {
  stagePages(path.join(__dirname, '..', 'dist'));
  console.log('Prepared dist/pages/index.html');
}

module.exports = { stagePages };
