// Offline use and updates, with the service worker on. `site` is a throwaway copy of the app
// served like GitHub Pages (every file cached for 10 minutes), so "publishing" an update
// here means editing that copy.
const fs = require('fs');
const path = require('path');

// Today's main "Log period started" button opens the Log pop-up: pick Medium and close it (which saves)
async function logPeriodStart(page) {
  await page.click('.screen [data-action="open-log"]:text-matches("Log period started|Log today|Yes, log today")', { timeout: 5000 });
  await page.click('.sheet .tile.flow[data-v="Medium"]');
  await page.click('.sheet-x');
  await page.waitForTimeout(200);
}

// The Today screen's main card (the newer layout) or the older cycle ring
const TODAY = '.today-card, .ring';

module.exports = async function updates(browser, baseURL, site) {
  const results = [];
  const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail });

  function publish(n) {
    const sw = path.join(site, 'sw.js');
    fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace(/const VERSION = '[^']+'/, `const VERSION = 'test-${n}'`));
    const app = path.join(site, 'js/app.js');
    fs.writeFileSync(app, fs.readFileSync(app, 'utf8').replace(/Cycle · private, on-device[^<]*/, `Cycle · private, on-device (build ${n})`));
  }
  const build = async (page) => {
    await page.goto(baseURL + '#settings');
    await page.waitForSelector('.screen');
    return ((await page.locator('#app').innerText()).match(/\(build (\d+)\)/) || [])[1] || 'original';
  };

  const ctx = await browser.newContext({ viewport: { width: 412, height: 940 }, isMobile: true, hasTouch: true, timezoneId: 'Europe/London' });
  // A phone on mobile data: the icons the offline copy needs arrive slowly
  await ctx.route('**/icons/**', async (r) => {
    await new Promise((s) => setTimeout(s, 2000));
    await r.continue();
  });
  const page = await ctx.newPage();
  let loads = 0;
  page.on('load', () => loads++);

  // First ever open, from the gift link: the giver starts typing straight away
  await page.goto(baseURL + '?name=Sam&from=Alex');
  await page.click('[data-action="setup-next"]');
  await page.fill('#last', '2026-12-10');
  await page.click('[data-action="setup-next"]');
  await page.click('[data-action="setup-cycle"][data-v="1"]');
  await page.waitForTimeout(4000);
  const cycle = await page.locator('.stepper output').first().innerText().catch(() => '');
  ok('first open: the page does not reload by itself while setup is being filled in', loads === 1 && cycle === '29', `page loads: ${loads}, cycle shown: ${cycle}`);
  ok('first open: gift link details are not left in the address bar', !(await page.evaluate(() => location.search)));
  await page.click('[data-action="setup-next"]');
  await page.click('[data-action="setup-next"]');
  await page.waitForSelector(TODAY);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
  ok('offline copy is ready after the first open', await page.evaluate(() => !!navigator.serviceWorker.controller));

  // Offline
  await ctx.setOffline(true);
  await page.reload();
  ok('offline: the app opens on Today', await page.waitForSelector(TODAY, { timeout: 5000 }).then(() => true, () => false));
  const p2 = await ctx.newPage();
  await p2.goto(baseURL + '?name=Sam#calendar').catch(() => {});
  ok('offline: opening the gift link again still works', await p2.waitForSelector('.cal-grid', { timeout: 5000 }).then(() => true, () => false));
  await p2.close();
  await logPeriodStart(page).catch(() => {});
  // "today" on the phone's own clock (this check doesn't fake the date)
  const loggedDay = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  ok('offline: logging works', await page.evaluate((k) => !!JSON.parse(localStorage.getItem('cycle-app-data-v1')).days[k], loggedDay).catch(() => false));
  await page.click('[data-action="close-surprise"]').catch(() => {});
  await ctx.setOffline(false);

  // An update, then a second one a few minutes later (inside the 10-minute cache window)
  for (const n of [1, 2]) {
    publish(n);
    await page.goto(baseURL + '#today');
    await page.reload();
    const banner = await page.waitForSelector('[data-action="update-now"]', { timeout: 10000 }).then(() => true, () => false);
    ok(`update ${n}: "Update ready" shows on Today`, banner);
    // Other prompt cards (here the reminder offer) wait until the update is done
    const cards = await page.$$eval('.banner p b', (x) => x.map((e) => e.textContent));
    ok(`update ${n}: it is the only prompt card on Today`, cards.join() === 'Update ready', cards.join(' + '));
    if (banner) {
      await Promise.all([page.waitForEvent('load', { timeout: 10000 }).catch(() => {}), page.click('[data-action="update-now"]')]);
    }
    const running = await build(page);
    ok(`update ${n}: after Tap to refresh the new version is running`, running === String(n), `running: ${running}`);
  }
  const data = await page.evaluate(() => JSON.parse(localStorage.getItem('cycle-app-data-v1')));
  ok('updates leave her data untouched', data.profile.name === 'Sam' && data.days[loggedDay] && data.days['2026-12-10']);

  // Every file the app loads must be in the offline list
  const swText = fs.readFileSync(path.join(site, 'sw.js'), 'utf8');
  const jsFiles = fs.readdirSync(path.join(site, 'js')).filter((f) => f.endsWith('.js'));
  const jsText = jsFiles.map((f) => fs.readFileSync(path.join(site, 'js', f), 'utf8')).join('\n');
  const missing = [...new Set([...jsText.matchAll(/from '\.\/([^']+)'/g)].map((m) => 'js/' + m[1]))].filter((f) => !swText.includes(`'${f}'`));
  ok('every script the app loads is kept for offline use', !missing.length, 'missing from sw.js: ' + missing.join(', '));
  const images = [...new Set([...jsText.matchAll(/'(img\/[^']+\.(?:svg|png|webp))'/g)].map((m) => m[1]))];
  const noFile = images.filter((f) => !fs.existsSync(path.join(site, f)));
  const notKept = images.filter((f) => !swText.includes(`'${f}'`));
  ok(`every picture the app shows exists and is kept for offline use (${images.length})`, !noFile.length && !notKept.length, [noFile.length && 'missing files: ' + noFile.join(', '), notKept.length && 'missing from sw.js: ' + notKept.join(', ')].filter(Boolean).join('; '));

  // After the updates, the pictures still come up with no connection
  await ctx.setOffline(true);
  const offlinePics = await page.evaluate(async (list) => {
    const bad = [];
    for (const f of list) {
      const r = await fetch(f).catch(() => null);
      if (!r || !r.ok || !(await r.text()).includes('<svg')) bad.push(f);
    }
    return bad;
  }, images.filter((f) => f.endsWith('.svg')));
  ok('offline after an update: every food picture is still there', !offlinePics.length, offlinePics.join(', '));
  await page.goto(baseURL + '#food');
  await page.waitForSelector('.food-screen', { timeout: 5000 }).catch(() => {});
  const broken = await page.evaluate(async () => {
    const imgs = [...document.querySelectorAll('.food-screen img')];
    await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
    return { shown: imgs.length, broken: imgs.filter((i) => !i.naturalWidth).map((i) => i.getAttribute('src')) };
  });
  ok(`offline after an update: Food tab pictures load (${broken.shown})`, (await page.isVisible('.food-screen')) && broken.shown > 0 && !broken.broken.length, `${broken.shown} pictures, broken: ${broken.broken.join(', ')}`);
  await ctx.setOffline(false);

  await ctx.close();

  // The reminder notification: a real (empty) push delivered to the service worker
  {
    const ctx = await browser.newContext(); // a fresh one, without the slowed-down icons
    await ctx.grantPermissions(['notifications'], { origin: new URL(baseURL).origin });
    const page = await ctx.newPage();
    await page.goto(baseURL);
    await page.evaluate(() => navigator.serviceWorker.ready);
    const cdp = await ctx.newCDPSession(page);
    const reg = new Promise((r) => cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => e.registrations[0] && r(e.registrations[0].registrationId)));
    await cdp.send('ServiceWorker.enable');
    const registrationId = await reg;
    const push = async (logged) => {
      await page.evaluate(async (on) => {
        const n = new Date();
        const today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
        await (await caches.open('cycle-reminder-logged')).put('logged', new Response(on ? today : ''));
      }, logged);
      await cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(baseURL).origin, registrationId, data: '' });
      const title = logged ? 'All done' : 'Log today';
      // (waitForFunction can't be used: it doesn't wait for answers that arrive later)
      let shown;
      for (let i = 0; i < 100; i++) {
        shown = await page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body, actions: n.actions.length, open: n.data.open, silent: n.silent })));
        if (shown.some((n) => n.title === title)) break;
        await page.waitForTimeout(100);
      }
      return shown;
    };
    const asked = await push(false);
    ok('reminder notification: asks her to log and opens today\'s log', asked.length === 1 && asked[0].title === 'Log today' && asked[0].actions === 2 && /^log\/\d{4}-\d\d-\d\d$/.test(asked[0].open), JSON.stringify(asked));
    ok('reminder notification: never mentions periods', !/period|cycle|flow/i.test(asked.map((n) => n.title + n.body).join()));
    const done = await push(true);
    ok('reminder notification: quiet and different if today is already logged, and replaces the old one', done.length === 1 && done[0].title === 'All done' && done[0].silent, JSON.stringify(done));
    for (const f of ['icons/reminder-bear.png', 'icons/reminder-badge.png']) ok(`${f} exists and is kept for offline use`, fs.existsSync(path.join(site, f)) && swText.includes(`'${f}'`));
    await ctx.close();
  }

  return results;
};
