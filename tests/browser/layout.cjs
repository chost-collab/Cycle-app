// Shows every screen at many phone sizes, text sizes, light and dark,
// and records layout problems found by page-checks.cjs.
//
// Bigger text: Chrome on Android turns the phone's font size into page zoom,
// so "130% text" on a 412px-wide phone is the same as a 317px-wide screen.
const path = require('path');
const { S } = require('./data.cjs');
const pageChecks = require('./page-checks.cjs');
const pretendPush = require('./pretend-push.cjs');

// Today's main "Log period started" button opens the Log pop-up: pick Medium and close it (which saves)
async function logPeriodStart(page) {
  await page.click('.screen [data-action="open-log"]:text-matches("Log period started|Log today|Yes, log today")', { timeout: 5000 });
  await page.click('.sheet .tile.flow[data-v="Medium"]');
  await page.click('.sheet-x');
  await page.waitForTimeout(200);
}


const setups = [];
for (const z of [1, 1.15, 1.3, 1.5, 1.75, 2]) setups.push({ name: `flip main screen, ${Math.round(z * 100)}% text`, w: 412 / z, h: 940 / z });
for (const z of [1, 1.3]) setups.push({ name: `360px phone, ${Math.round(z * 100)}% text`, w: 360 / z, h: 740 / z });
for (const z of [1, 1.3]) setups.push({ name: `390px phone, ${Math.round(z * 100)}% text`, w: 390 / z, h: 800 / z });
for (const z of [1, 1.15, 1.3]) setups.push({ name: `cover screen, ${Math.round(z * 100)}% text`, w: 300 / z, h: 312 / z });

// [data, label, address, buttons to tap first]
// One starting with "." or "#" is a CSS class or id. A last "offer" or "on" makes reminders available (see pretend-push.cjs).
// A button name starting with "?" is optional: if it isn't shown at this size
// (for example the phase button, hidden on the cover screen), the screen is skipped.
const screens = [
  ['fresh', 'setup: gift form', ''],
  ['freshGift', 'setup: welcome', ''],
  ['freshGift', 'setup: last period', '', ['setup-next']],
  ['freshGift', 'setup: cycle length', '', ['setup-next', 'setup-next']],
  ['freshGift', 'setup: period length', '', ['setup-next', 'setup-next', 'setup-next']],
  ['typical', 'today', '#today'],
  ['typical', 'calendar', '#calendar'],
  ['typical', 'log step 1 (bleeding)', '#log/2026-12-21'],
  ['typical', 'log step 2 (body)', '#log/2026-12-21', ['sheet-next']],
  ['typical', 'log step 3 (mood)', '#log/2026-12-21', ['sheet-next', 'sheet-next']],
  ['typical', 'log step 4 (a bit more)', '#log/2026-12-21', ['sheet-next', 'sheet-next', 'sheet-next']],
  ['typical', 'log step 4 with note open', '#log/2026-12-21', ['sheet-next', 'sheet-next', 'sheet-next', 'sheet-note']],
  ['typical', 'log a past day', '#log/2026-12-18'],
  ['typical', 'history', '#history'],
  ['typical', 'settings', '#settings'],
  ['typical', 'notes', '#notes'],
  ['typical', 'choose a PIN', '#pin'],
  ['onPeriod', 'today on period', '#today'],
  ['onPeriod', 'calendar on period', '#calendar'],
  ['fertile', 'today fertile', '#today'],
  ['fertile', 'calendar fertile', '#calendar'],
  ['fertileOff', 'calendar fertile off', '#calendar'],
  ['late', 'today late', '#today'],
  ['late', 'calendar late', '#calendar'],
  ['longGap', 'today after months away', '#today'],
  ['irregular', 'today irregular', '#today'],
  ['irregular', 'history irregular', '#history'],
  ['missedOne', 'today after a missed log', '#today'],
  ['longCycle', 'today with 40-day cycles', '#today'],
  ['shortCycle', 'today with 21-day cycles', '#today'],
  ['missedOne', 'history after a missed log', '#history'],
  ['longText', 'today, lots logged', '#today'],
  ['longText', 'calendar, long note', '#calendar'],
  ['longText', 'log, every symptom picked', '#log/2026-12-21', ['sheet-next']],
  ['longText', 'history, two years', '#history'],
  ['longText', 'notes, many', '#notes'],
  ['longText', 'gift message', '#gift'],
  ['nudge', 'today with backup reminder', '#today'],
  ['pin', 'PIN lock', '#today'],
  ['surprise', 'note from you pop-up', '#today'],
  ['onPeriod', 'phase pop-up: menstrual', '#today', ['?phase-info']],
  ['longCycle', 'phase pop-up: follicular', '#today', ['?phase-info']],
  ['fertile', 'phase pop-up: ovulatory', '#today', ['?phase-info']],
  ['typical', 'phase pop-up: luteal', '#today', ['?phase-info']],
  ['spotting', 'calendar with spotting days', '#calendar'],
  ['loggedAfterPeriod', 'today, logged after a period', '#today'],
  ['typical', 'food', '#food'],
  ['onPeriod', 'food on period', '#food'],
  ['fertile', 'food fertile', '#food'],
  ['late', 'food late', '#food'],
  ['foodEmpty', 'food with nothing logged', '#food'],
  ['foodBusy', 'food, ticks and long extras', '#food'],
  ['typical', 'today with the reminder offer', '#today', [], 'offer'],
  ['longText', 'how reminders work pop-up', '#settings', ['.switch'], 'offer'],
  ['typical', 'settings with reminders on', '#settings', [], 'on'],
  ['typical', 'settings with reminders after missed days', '#settings', ['#when-miss'], 'on'],
  ['longText', 'period reminders pop-up', '#settings', ['#when-due'], 'on'],
  ['typical', 'settings with period reminders', '#settings', ['#when-due', 'remind-due'], 'on'],
  // The longest greeting, with a long name (the 6th item is the time on the phone's clock)
  ['longText', 'today at 11:11, long name', '#today', [], null, '2026-12-21T11:11:20Z'],
];

module.exports = async function layout(browser, baseURL, outDir) {
  const failures = [];
  const warnings = new Set();
  let checked = 0;
  let skipped = 0;
  for (const s of setups) {
    for (const theme of ['light', 'dark']) {
      for (const [data, label, hash, taps, reminders, time] of screens) {
        const ctx = await browser.newContext({
          viewport: { width: Math.round(s.w), height: Math.round(s.h) },
          deviceScaleFactor: 1,
          isMobile: true,
          hasTouch: true,
          colorScheme: theme,
          timezoneId: 'Europe/London',
          serviceWorkers: 'block',
        });
        const where = `${label} | ${s.name} | ${theme}`;
        try {
          await ctx.clock.setFixedTime(new Date(time || '2026-12-21T10:00:00Z'));
          const page = await ctx.newPage();
          const errors = [];
          page.on('pageerror', (e) => errors.push(e.message));
          if (reminders) {
            // The pretend timer answers here, so the page never tries the network for it
            await ctx.route('https://timer.test/**', (r) => r.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'PUT, DELETE', 'Access-Control-Allow-Headers': 'Content-Type' } }));
            await page.addInitScript(pretendPush, { on: reminders === 'on' });
          }
          await page.goto(baseURL);
          await page.evaluate((d) => localStorage.setItem('cycle-app-data-v1', JSON.stringify(d)), S[data]);
          await page.goto(baseURL + hash);
          await page.reload();
          await page.waitForSelector('.screen');
          let hidden = false;
          for (const a of taps || []) {
            const sel = /^[.#]/.test(a) ? a : `[data-action="${a.replace(/^\?/, '')}"]`;
            if (a.startsWith('?') && !(await page.isVisible(sel))) { hidden = true; break; }
            await page.click(sel, { timeout: 5000 });
          }
          if (hidden) { skipped++; await ctx.close(); continue; }
          if (data === 'surprise') {
            await page.evaluate(() => (Math.random = () => 0));
            await logPeriodStart(page);
            await page.waitForSelector('.overlay');
          }
          await page.evaluate(() => document.fonts.ready);
          const { fail, warn } = await page.evaluate(pageChecks);
          if (label.startsWith('today')) {
            const gear = page.locator('a[href="#settings"]');
            if (!(await gear.count()) || !(await gear.first().isVisible())) fail.push('no way to reach Settings');
          }
          if (errors.length) fail.push('script error: ' + errors.join('; '));
          warn.forEach((w) => warnings.add(`${label}: ${w}`));
          if (fail.length) {
            const shot = path.join(outDir, `${where.replace(/[^a-z0-9]+/gi, '-')}.png`);
            await page.screenshot({ path: shot, fullPage: true });
            failures.push({ where, problems: fail, shot });
          }
        } catch (e) {
          failures.push({ where, problems: ['could not show this screen: ' + e.message.split('\n')[0]] });
        }
        checked++;
        await ctx.close();
      }
    }
  }
  return { checked, skipped, failures, warnings: [...warnings] };
};
