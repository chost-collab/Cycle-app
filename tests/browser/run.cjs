// Browser checks for the whole app. Run from the repository folder:
//   npm install --no-save --no-package-lock playwright@1.63.0 && npx playwright install chromium   (once)
//   node tests/browser/run.cjs            (everything, about 3 minutes)
//   node tests/browser/run.cjs journeys   (just one part: layout, journeys or updates)
// Exits with an error if anything fails. Screenshots of failing screens go to tests/browser/out/.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(__dirname, 'out');
const only = process.argv[2];

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

// Serves a folder the way GitHub Pages does, including its 10-minute caching.
function serve(dir) {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    let file = path.join(dir, url);
    if (!file.startsWith(dir)) return res.writeHead(403).end();
    if (url.endsWith('/')) file = path.join(file, 'index.html');
    fs.readFile(file, (err, body) => {
      if (err) return res.writeHead(404).end('not found');
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' });
      res.end(body);
    });
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, url: `http://127.0.0.1:${server.address().port}/` })));
}

function copySite() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cycle-site-'));
  fs.cpSync(ROOT, dir, { recursive: true, filter: (src) => !/[\\/](\.git|node_modules|tests)([\\/]|$)/.test(src.slice(ROOT.length)) });
  return dir;
}

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const app = await serve(ROOT);
  let failed = 0;
  const report = (title, results) => {
    console.log(`\n== ${title}`);
    for (const r of results) {
      if (!r.pass) failed++;
      console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.pass ? '' : '\n      ' + r.detail}`);
    }
  };

  if (!only || only === 'layout') {
    const t = Date.now();
    const { checked, skipped, failures, warnings } = await require('./layout.cjs')(browser, app.url, OUT);
    console.log(`\n== Layout: ${checked} screens checked in ${Math.round((Date.now() - t) / 1000)}s, ${failures.length} with problems${skipped ? ` (${skipped} not shown at that size)` : ''}`);
    // Group the same problem seen on many setups
    const grouped = {};
    for (const f of failures) for (const p of f.problems) (grouped[`${f.where.split(' | ')[0]}: ${p}`] ||= []).push(f.where.split(' | ').slice(1).join(', '));
    for (const [p, where] of Object.entries(grouped)) console.log(`FAIL  ${p}\n      on ${where.length} setups, e.g. ${where.slice(0, 3).join('; ')}`);
    if (warnings.length) console.log(`(notes, not failures: ${warnings.slice(0, 5).join(' / ')})`);
    failed += failures.length;
  }
  if (!only || only === 'journeys') report('Journeys', await require('./journeys.cjs')(browser, app.url));
  if (!only || only === 'updates') {
    const site = copySite();
    const copy = await serve(site);
    // The full browser, since the light one can't show notifications
    const full = await chromium.launch({ channel: 'chromium' });
    report('Offline and updates', await require('./updates.cjs')(full, copy.url, site));
    await full.close();
    copy.server.close();
    fs.rmSync(site, { recursive: true, force: true });
  }

  await browser.close();
  app.server.close();
  console.log(failed ? `\n${failed} problem(s) found.` : '\nAll browser checks passed.');
  process.exit(failed ? 1 : 0);
})();
