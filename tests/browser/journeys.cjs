// Clicks through the main journeys like she would, and checks the results.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { S } = require('./data.cjs');
const pretendPush = require('./pretend-push.cjs');

// Today's main "Log period started" button opens the Log pop-up: pick Medium and close it (which saves)
async function logPeriodStart(page) {
  await page.click('.screen [data-action="open-log"]:text-matches("Log period started|Log today|Yes, log today")', { timeout: 5000 });
  await page.click('.sheet .tile.flow[data-v="Medium"]');
  await page.click('.sheet-x');
  await page.waitForTimeout(200);
}


let URL = '';
// The Today screen's main card (the newer layout) or the older cycle ring
const TODAY = '.today-card, .ring';
const KEY = 'cycle-app-data-v1';
const results = [];
const ok = (name, cond, detail = '') => results.push({ name, pass: !!cond, detail });

async function fresh(browser, { data, time = '2026-12-21T10:00:00Z', w = 412, h = 940, hash = '', query = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, timezoneId: 'Europe/London', serviceWorkers: 'block', acceptDownloads: true });
  await ctx.clock.install({ time: new Date(time) });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('dialog', (d) => (page.onDialog ? page.onDialog(d) : d.accept()));
  await page.goto(URL);
  if (data) await page.evaluate(([k, d]) => localStorage.setItem(k, JSON.stringify(d)), [KEY, data]);
  else await page.evaluate((k) => localStorage.removeItem(k), KEY);
  await page.goto(URL + query + hash);
  await page.reload();
  await page.waitForSelector('.screen');
  return { ctx, page };
}
// The Log pop-up: answer each of the 4 steps (anything left out is skipped), then Save
async function logSteps(page, { flow, symptoms = [], moods = [], extras = [], note } = {}) {
  await page.waitForSelector('.sheet');
  if (flow) await page.click(`.sheet [data-kind="flow"][data-v="${flow}"]`);
  await page.click('[data-action="sheet-next"]');
  for (const x of symptoms) await page.click(`.sheet [data-kind="sym"][data-v="${x}"]`);
  await page.click('[data-action="sheet-next"]');
  for (const x of moods) await page.click(`.sheet [data-kind="mood"][data-v="${x}"]`);
  await page.click('[data-action="sheet-next"]');
  for (const x of extras) await page.click(`.sheet [data-kind="extra"][data-v="${x}"]`);
  if (note !== undefined) {
    if (!(await page.$('#note'))) await page.click('[data-action="sheet-note"]');
    await page.fill('#note', note);
  }
  await page.click('[data-action="sheet-next"]'); // Save
  await page.waitForTimeout(150);
}
const sheetStep = (page) => page.getAttribute('.sheet-dots', 'aria-label').catch(() => null);
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const text = (page) => page.locator('#app').innerText();

module.exports = async function journeys(browser, baseURL) {
  URL = baseURL;
  results.length = 0;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cycle-journeys-'));

  const setupTo = async (page, last) => {
    await page.click('[data-action="gift-skip"]');
    await page.click('[data-action="setup-next"]');
    if (last) await page.fill('#last', last);
    await page.click('[data-action="setup-next"]');
  };
  // 1. Gift form, then setup with a last-period date, then Today shows predictions
  {
    const { ctx, page } = await fresh(browser);
    await page.click('[data-action="gift-done"]');
    ok('gift form: asks for their name before continuing', (await page.locator('.toast').innerText().catch(() => '')).includes('name'));
    await page.fill('#g-name', 'Sam');
    await page.fill('#g-from', 'Alex');
    await page.fill('#g-msg', 'Happy Christmas <3');
    await page.click('[data-action="gift-done"]');
    let t = await text(page);
    ok('welcome shows her name, the giver and the message', t.includes('Welcome, Sam') && t.includes('Alex') && t.includes('Happy Christmas <3'), t.slice(0, 200));
    await page.click('[data-action="setup-next"]');
    await page.fill('#last', '2026-12-10');
    await page.click('[data-action="setup-next"]');
    await page.click('[data-action="setup-cycle"][data-v="1"]');
    await page.click('[data-action="setup-next"]');
    await page.click('[data-action="setup-period"][data-v="-1"]');
    await page.click('[data-action="setup-back"]');
    t = await text(page);
    ok('Back keeps her answer (cycle still 29)', t.includes('29'), t.slice(0, 200));
    await page.click('[data-action="setup-next"]');
    await page.click('[data-action="setup-next"]');
    await page.waitForSelector(TODAY);
    const d = await stored(page);
    const periodDays = Object.keys(d.days).filter((k) => d.days[k].period).sort();
    ok('setup saves 4 estimated period days from 10 Dec', periodDays.join() === '2026-12-10,2026-12-11,2026-12-12,2026-12-13', periodDays.join());
    ok('setup saves cycle 29 / period 4', d.settings.cycleLength === 29 && d.settings.periodLength === 4);
    t = await text(page);
    ok('Today greets by name and shows day 12 of the cycle', t.includes('Sam') && /Day\s*12\b/.test(t), t.slice(0, 200));
    ok('no script errors (setup)', !page.errors.length, page.errors.join());
    await ctx.close();
  }

  // 2. Setup with today's date as last period start: nothing assumed, app asks
  {
    const { ctx, page } = await fresh(browser);
    await setupTo(page, '2026-12-21');
    await page.click('[data-action="setup-next"]');
    await page.click('[data-action="setup-next"]');
    await page.waitForTimeout(200);
    const t = await text(page);
    ok('setup with today as start: shows "No periods logged yet"', t.includes('No periods logged yet'), t.slice(0, 200));
    await ctx.close();
  }

  // 3. Setup with a future date typed in is clamped to today; "I don't remember" works
  {
    const { ctx, page } = await fresh(browser);
    await setupTo(page, '2027-01-05');
    await page.click('[data-action="setup-next"]');
    await page.click('[data-action="setup-next"]');
    await page.waitForTimeout(200);
    const d = await stored(page);
    ok('future last-period date does not create future period days', d.setupDone && !Object.keys(d.days).some((k) => k > '2026-12-21'), Object.keys(d.days).join());
    await ctx.close();
    const b = await fresh(browser);
    await b.page.click('[data-action="gift-skip"]');
    await b.page.click('[data-action="setup-next"]');
    await b.page.click('[data-action="setup-unsure"]');
    await b.page.click('[data-action="setup-next"]');
    await b.page.click('[data-action="setup-next"]');
    await b.page.waitForTimeout(200);
    ok('"I don\'t remember" finishes setup with no period days', (await text(b.page)).includes('No periods logged yet'));
    await b.ctx.close();
  }

  // 4. Quick log, then the next day "Still on your period?" -> It's ended
  {
    const { ctx, page } = await fresh(browser, { data: { ...S.typical, notes: [] } });
    await logPeriodStart(page);
    let t = await text(page);
    ok('quick log: Period day 1', t.includes('Period day 1'), t.slice(0, 200));
    await ctx.clock.setSystemTime(new Date('2026-12-22T09:00:00Z'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    t = await text(page);
    ok('next day: asks "Still on your period?"', t.includes('Still on your period?'), t.slice(0, 300));
    await page.click('[data-action="period-ended"]');
    t = await text(page);
    ok('after "It\'s ended": offers a gentle Log today, not a new period', t.includes('Log today') && !t.includes('Log period started') && !t.includes('Still on your period?'), t.slice(0, 300));
    await page.reload();
    await page.waitForSelector('.screen');
    t = await text(page);
    ok('after reopening the app the same day, it does not ask again', !t.includes('Still on your period?'), t.slice(0, 300));
    await ctx.close();
  }

  // 5. Log pop-up: all four steps, then change it, then the ways of closing
  {
    const { ctx, page } = await fresh(browser, { data: { ...S.typical, notes: [] } });
    await page.goto(URL + '#log/2026-12-21');
    await logSteps(page, { flow: 'Heavy', symptoms: ['Cramps'], moods: ['Calm'], extras: ['SocialAlone', 'WorkoutRest'], note: 'hot water bottle' });
    let d = await stored(page);
    const e = d.days['2026-12-21'];
    ok('Log pop-up saves bleeding, symptom, mood, extras and note', e && e.period && e.flow === 'Heavy' && e.symptoms[0] === 'Cramps' && e.moods[0] === 'Calm' && e.social === 'SocialAlone' && e.workout === 'WorkoutRest' && e.note === 'hot water bottle', JSON.stringify(e));
    ok('after Save, the pop-up closes on Today', !(await page.isVisible('.sheet')) && ['', '#today'].includes(await page.evaluate(() => location.hash)) && (await page.isVisible(TODAY)), await page.evaluate(() => location.hash));
    const chips = (await page.locator('.sticker-chip').allInnerTexts()).join('|');
    ok('Today shows the logged answers as sticker chips', chips.includes('Cramps') && chips.includes('Calm') && chips.includes('Me time'), chips);
    await page.goto(URL + '#log/2026-12-21');
    await page.click('.sheet [data-kind="flow"][data-v="None"]');
    await page.click('.sheet-x');
    await page.waitForTimeout(150);
    d = await stored(page);
    ok('closing with X saves the change (None keeps symptoms, no longer a period day)', d.days['2026-12-21'] && !d.days['2026-12-21'].period && d.days['2026-12-21'].symptoms.length === 1, JSON.stringify(d.days['2026-12-21']));
    await page.goto(URL + '#log/2026-12-21');
    await page.click('.sheet [data-kind="flow"][data-v="Spotting"]');
    await page.click('.sheet-dim', { position: { x: 20, y: 20 } });
    await page.waitForTimeout(150);
    d = await stored(page);
    ok('tapping outside saves; Spotting is not a period day', d.days['2026-12-21']?.flow === 'Spotting' && !d.days['2026-12-21'].period, JSON.stringify(d.days['2026-12-21']));
    await page.goto(URL + '#log/2026-12-20');
    await page.click('.sheet [data-kind="flow"][data-v="Light"]');
    await page.goBack();
    await page.waitForTimeout(150);
    d = await stored(page);
    ok('phone Back closes the pop-up and saves', !(await page.isVisible('.sheet')) && d.days['2026-12-20']?.flow === 'Light', JSON.stringify(d.days['2026-12-20']));
    await page.goto(URL + '#log/2026-12-19');
    await page.click('.sheet [data-kind="flow"][data-v="Heavy"]');
    await page.click('[data-action="sheet-back"]'); // "Skip all" on step 1
    await page.waitForTimeout(150);
    d = await stored(page);
    ok('Skip all closes without saving', !(await page.isVisible('.sheet')) && !d.days['2026-12-19'], JSON.stringify(d.days['2026-12-19']));
    await page.goto(URL + '#log/2026-12-21');
    await page.click('[data-action="sheet-next"]');
    await page.click('[data-action="sheet-back"]');
    ok('Back goes to the previous step', (await sheetStep(page)) === 'Step 1 of 4', await sheetStep(page));
    await page.click('.sheet-x');
    await ctx.close();
  }

  // 5a. Old logs with Spotting as a symptom move it to bleeding
  {
    const old = JSON.parse(JSON.stringify(S.typical));
    old.days['2026-12-15'] = { period: false, flow: null, symptoms: ['Spotting', 'Cramps'], moods: [], note: '' };
    old.days['2026-11-25'] = { ...old.days['2026-11-25'], symptoms: ['Spotting'] };
    const { ctx, page } = await fresh(browser, { data: old });
    const d = await stored(page);
    const a = d.days['2026-12-15'];
    const b = d.days['2026-11-25'];
    ok('old Spotting symptom becomes Spotting bleeding', a.flow === 'Spotting' && !a.symptoms.includes('Spotting') && a.symptoms.includes('Cramps') && !a.period, JSON.stringify(a));
    ok('old Spotting on a period day keeps the period flow', b.period && b.flow !== 'Spotting' && !b.symptoms.includes('Spotting'), JSON.stringify(b));
    await ctx.close();
  }

  // 5b. Today quick buttons open the Log pop-up on their own step
  {
    const { ctx, page } = await fresh(browser, { data: { ...S.typical, notes: [] }, w: 360, h: 740 });
    for (const [label, step] of [['Flow', 1], ['Symptoms', 2], ['Mood', 3], ['Note', 4]]) {
      await page.goto(URL + '#today');
      await page.locator('.quick button', { hasText: label }).click();
      await page.waitForSelector('.sheet');
      ok(`Today "${label}" button opens the Log pop-up at step ${step}`, (await sheetStep(page)) === `Step ${step} of 4`, await sheetStep(page));
      if (label === 'Note') ok('Note opens with the note box ready to type in', await page.evaluate(() => document.activeElement?.id === 'note'));
      await page.click('.sheet-x');
      await page.waitForTimeout(100);
    }
    await ctx.close();
  }

  // 6. Log pop-up for a future date, or a nonsense date, falls back to today
  {
    const { ctx, page } = await fresh(browser, { data: S.typical, hash: '#log/2027-02-01' });
    ok('future log date falls back to today', (await page.locator('.sheet-date').innerText().catch(() => '')) === 'Today');
    await page.click('.sheet-x');
    await page.goto(URL + '#log/banana');
    ok('nonsense log date falls back to today', (await page.locator('.sheet-date').innerText().catch(() => '')) === 'Today');
    await ctx.close();
  }

  // 7. Calendar: month navigation across year end, select day, log past day
  {
    const { ctx, page } = await fresh(browser, { data: S.typical, hash: '#calendar' });
    await page.click('[data-action="month"][data-v="1"]');
    let t = await text(page);
    ok('calendar next month: January 2027', t.includes('January 2027'));
    const predicted = await page.$$eval('.cal-day.predicted', (els) => els.map((e) => e.dataset.date));
    ok('January shows predicted period 19-23 Jan', predicted.join() === '2027-01-19,2027-01-20,2027-01-21,2027-01-22,2027-01-23', predicted.join());
    await page.click('[data-action="month"][data-v="-1"]');
    await page.click('[data-action="month"][data-v="-1"]');
    t = await text(page);
    ok('calendar back two months: November 2026', t.includes('November 2026'));
    await page.click('[data-date="2026-11-24"]');
    t = await text(page);
    ok('selecting 24 Nov shows "period" and Edit', t.includes('period') && t.includes('Edit this day'), t.slice(-300));
    await page.click('[data-action="open-log"]');
    await page.waitForSelector('.sheet');
    const q = await page.locator('#sheet-q').innerText();
    ok('Edit this day opens the Log pop-up over the Calendar, asking about that day', q.includes('that day') && (await page.isVisible('.cal-grid')), q);
    await page.click('.sheet-x');
    // future day has no log button
    await page.click('[data-action="month"][data-v="1"]');
    await page.click('[data-date="2026-12-28"]');
    t = await text(page);
    ok('future day: no log button', !t.includes('Log this day') && !t.includes('Edit this day'));
    await ctx.close();
  }

  // 8. Notes: add, surprise at most once per period, unopened first
  {
    const { ctx, page } = await fresh(browser, { data: { ...S.typical, notes: [] }, hash: '#notes' });
    await page.fill('#newnote', 'Be kind to yourself');
    await page.click('[data-action="add-note"]');
    let d = await stored(page);
    ok('note saved', d.notes.length === 1 && d.notes[0].text === 'Be kind to yourself');
    let t = await text(page);
    ok('notes screen: 1 note waiting, text hidden', t.includes('1 note waiting') && !t.includes('Be kind to yourself'));
    await page.evaluate(() => (Math.random = () => 0));
    await page.goto(URL + '#today');
    await logPeriodStart(page);
    ok('surprise note appears when logging period start (forced chance)', await page.isVisible('.overlay'));
    await page.click('[data-action="close-surprise"]');
    // log again same period via log screen: should not show again
    await page.goto(URL + '#log/2026-12-21');
    await logSteps(page, { flow: 'Heavy' });
    ok('no second surprise in the same period', !(await page.isVisible('.overlay')));
    d = await stored(page);
    ok('note marked opened', !!d.notes[0].openedAt);
    await page.goto(URL + '#notes');
    t = await text(page);
    ok('opened note listed under Already opened', t.includes('Already opened') && t.includes('Be kind to yourself'));
    await ctx.close();
  }

  // 8b. Android back while surprise is open
  {
    const { ctx, page } = await fresh(browser, { data: S.surprise, hash: '#calendar' });
    await page.goto(URL + '#today');
    await page.evaluate(() => (Math.random = () => 0));
    await logPeriodStart(page);
    await page.goBack();
    await page.waitForTimeout(200);
    ok('pressing Back closes the note pop-up', !(await page.isVisible('.overlay')), 'overlay still showing after Back');
    await ctx.close();
  }

  // 8c. "Feeling good today?" note prompt, a few days after a period ends, once per period
  {
    const { ctx, page } = await fresh(browser, { data: S.fertile }); // period ended 9 days ago
    let t = await text(page);
    ok('note prompt shows a few days after her period ends', t.includes('Feeling good today?'));
    await page.click('[data-action="note-nudge"][data-v="later"]');
    t = await text(page);
    ok('"Not now" hides the note prompt', !t.includes('Feeling good today?'));
    await page.reload();
    await page.waitForSelector('.screen');
    ok('note prompt stays hidden after reopening', !(await text(page)).includes('Feeling good today?'));
    await ctx.close();
  }
  {
    const { ctx, page } = await fresh(browser, { data: S.fertile, hash: '#calendar' });
    await page.goto(URL + '#today');
    await page.click('[data-action="note-nudge"][data-v="write"]');
    await page.waitForTimeout(200);
    ok('"Write a note" opens Notes to future me', (await text(page)).includes('Notes to future me'));
    await page.click('[data-action="back"]');
    await page.waitForTimeout(200);
    const t = await text(page);
    ok('Back from Notes returns to Today, prompt gone', (await page.evaluate(() => location.hash)) === '#today' && !t.includes('Feeling good today?'), await page.evaluate(() => location.hash));
    await ctx.close();
  }
  // 8d. Backup, reminder offer and note all due: one card at a time, in that order
  {
    const { ctx, page } = await fresh(browser, { data: { ...S.fertile, lastBackup: null, reminderOffered: false } });
    const cards = () => page.$$eval('.banner p b', (x) => x.map((e) => e.textContent).join(' + '));
    const seen = [await cards()];
    for (const a of ['dismiss-backup', 'remind-no', 'note-nudge"][data-v="later']) {
      await page.click(`.banner [data-action="${a}"]`);
      seen.push(await cards());
    }
    ok('Today shows one prompt card at a time: backup, reminder offer, then note', seen.join(' > ') === 'Time for a backup > Want a reminder to log? > Feeling good today? > ', seen.join(' > '));
    await ctx.close();
  }
  for (const [label, data, when] of [['during a period', S.onPeriod, '2026-12-21T10:00:00Z'], ['more than 10 days after', S.typical, '2026-12-21T10:00:00Z'], ['2 days after', S.fertile, '2026-12-14T10:00:00Z']]) {
    const { ctx, page } = await fresh(browser, { data: { ...data, reminderOffered: true }, time: when });
    ok(`note prompt does not show ${label}`, !(await text(page)).includes('Feeling good today?'));
    await ctx.close();
  }
  {
    const { ctx, page } = await fresh(browser, { data: S.surprise });
    await page.evaluate(() => (Math.random = () => 0));
    await logPeriodStart(page);
    await page.click('[data-action="close-surprise"][data-v="write"]');
    await page.waitForTimeout(200);
    ok('"Write one for future me" on the note pop-up opens Notes and closes the pop-up', (await text(page)).includes('Notes to future me') && !(await page.isVisible('.overlay')));
    await ctx.close();
  }

  // 9. PIN: set, lock on reopen, wrong PIN, right PIN
  {
    const { ctx, page } = await fresh(browser, { data: S.typical, hash: '#settings' });
    await page.click('[data-action="pin-on"]');
    for (const k of '1234') await page.click(`[data-action="pinset-key"][data-v="${k}"]`);
    for (const k of '1234') await page.click(`[data-action="pinset-key"][data-v="${k}"]`);
    await page.waitForTimeout(100);
    let d = await stored(page);
    ok('PIN saved (as a hash)', d.pinHash && d.pinHash.length === 64);
    await page.reload();
    await page.waitForSelector('.screen');
    let t = await text(page);
    ok('reopening asks for PIN', t.includes('Enter your PIN'));
    for (const k of '1111') await page.click(`[data-action="pin-key"][data-v="${k}"]`);
    await page.waitForTimeout(100);
    t = await text(page);
    ok('wrong PIN shows message', t.includes('That PIN is not right'));
    for (const k of '1234') await page.click(`[data-action="pin-key"][data-v="${k}"]`);
    await page.waitForTimeout(100);
    t = await text(page);
    ok('right PIN unlocks', !t.includes('Enter your PIN'));
    // background for 2 minutes -> locks
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    await ctx.clock.fastForward(120000);
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
    t = await text(page);
    ok('locks again after 2 minutes in the background', t.includes('Enter your PIN'));
    // mismatch on setup
    await ctx.close();
  }
  {
    const { ctx, page } = await fresh(browser, { data: S.typical, hash: '#pin' });
    for (const k of '1234') await page.click(`[data-action="pinset-key"][data-v="${k}"]`);
    for (const k of '9999') await page.click(`[data-action="pinset-key"][data-v="${k}"]`);
    await page.waitForTimeout(100);
    const t = await text(page);
    const d = await stored(page);
    ok("mismatched PIN confirm: says they didn't match and saves nothing", t.includes("didn't match") && !d.pinHash);
    await ctx.close();
  }
  // Forgot PIN: cancel keeps data, accept wipes
  {
    const { ctx, page } = await fresh(browser, { data: S.pin });
    page.onDialog = (dl) => dl.dismiss();
    await page.click('[data-action="forgot-pin"]');
    let d = await stored(page);
    ok('Forgot PIN, then Cancel: data kept', d && Object.keys(d.days).length > 0);
    page.onDialog = (dl) => dl.accept();
    await page.click('[data-action="forgot-pin"]');
    await page.waitForTimeout(100);
    const t = await text(page);
    ok('Forgot PIN, then OK: data wiped, back to the start', /Welcome|Setting this up/.test(t) && Object.keys((await stored(page))?.days || {}).length === 0, t.slice(0, 120));
    await ctx.close();
  }

  // 10. Backup and restore round trip
  {
    const { ctx, page } = await fresh(browser, { data: S.longText, hash: '#settings' });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-action="backup"]')]);
    const file = path.join(tmp, dl.suggestedFilename());
    await dl.saveAs(file);
    ok('backup file name', /^cycle-backup-2026-12-21\.json$/.test(dl.suggestedFilename()), dl.suggestedFilename());
    const before = await stored(page);
    ok('backup records last backup date', !!before.lastBackup);
    await ctx.close();

    const b = await fresh(browser);
    const [chooser] = await Promise.all([b.page.waitForEvent('filechooser'), b.page.click('[data-action="restore"]')]);
    await chooser.setFiles(file);
    await b.page.waitForSelector(TODAY);
    const after = await stored(b.page);
    ok('restore on a fresh phone brings back every day and note', JSON.stringify(after.days) === JSON.stringify(before.days) && after.notes.length === before.notes.length);
    ok('restore keeps settings and name', after.settings.cycleLength === before.settings.cycleLength && after.profile.name === before.profile.name);
    await b.ctx.close();

    // Restore over existing data, cancel
    const c = await fresh(browser, { data: S.typical, hash: '#settings' });
    c.page.onDialog = (dl) => dl.dismiss();
    const [ch2] = await Promise.all([c.page.waitForEvent('filechooser'), c.page.click('[data-action="restore"]')]);
    await ch2.setFiles(file);
    await c.page.waitForTimeout(300);
    const kept = await stored(c.page);
    ok('restore cancelled: current data kept', JSON.stringify(kept.days) === JSON.stringify(S.typical.days));
    await c.ctx.close();

    // Wrong files
    for (const [label, content] of [['a random JSON file', '{"hello":1}'], ['a broken file', 'not json at all'], ['a backup with empty days', '{"app":"cycle-app","days":null}'], ['a photo', '\u0089PNG....']]) {
      const f = path.join(tmp, 'bad-' + label.replace(/\W/g, '') + '.json');
      fs.writeFileSync(f, content);
      const x = await fresh(browser, { data: S.typical, hash: '#settings' });
      const [ch] = await Promise.all([x.page.waitForEvent('filechooser'), x.page.click('[data-action="restore"]')]);
      await ch.setFiles(f);
      await x.page.waitForTimeout(400);
      const toast = await x.page.locator('.toast').innerText().catch(() => '');
      const still = await stored(x.page);
      let usable = true;
      try { await x.page.goto(URL + '#today'); await x.page.waitForSelector(TODAY, { timeout: 2000 }); } catch { usable = false; }
      ok(`restoring ${label}: friendly message, data untouched, app still works`, !!toast && JSON.stringify(still.days) === JSON.stringify(S.typical.days) && usable && !x.page.errors.length, `toast="${toast}" errors=${x.page.errors.join('; ')} usable=${usable}`);
      await x.ctx.close();
    }
  }

  // 11. Gift link
  {
    const { ctx, page } = await fresh(browser, { query: '?name=Sam&from=Alex&msg=Happy%20Christmas%20%3Cb%3Ehi%3C%2Fb%3E' });
    const t = await text(page);
    const u = await page.evaluate(() => location.href);
    ok('gift link: welcome uses name and shows message', t.includes('Welcome, Sam') && t.includes('A little gift from Alex') && t.includes('Happy Christmas <b>hi</b>'), t.slice(0, 200));
    ok('gift link details removed from the address bar', !u.includes('name=') && !u.includes('msg='), u);
    await ctx.close();
  }

  // 12. Backup reminder: shows after 30 days without backup, Later hides for 30 days
  {
    const { ctx, page } = await fresh(browser, { data: S.nudge });
    let t = await text(page);
    ok('backup reminder shows', t.includes('Time for a backup'));
    await page.click('[data-action="dismiss-backup"]');
    t = await text(page);
    ok('Later hides the reminder', !t.includes('Time for a backup'));
    await ctx.close();
  }

  // 13. Delete all data
  {
    const { ctx, page } = await fresh(browser, { data: S.typical, hash: '#settings' });
    page.onDialog = (dl) => dl.dismiss();
    await page.click('[data-action="wipe"]');
    ok('Delete all, Cancel: data kept', Object.keys((await stored(page)).days).length > 0);
    page.onDialog = (dl) => dl.accept();
    await page.click('[data-action="wipe"]');
    await page.waitForTimeout(100);
    const tt = await text(page);
    ok('Delete all, OK: back to the start', /Welcome|Setting this up/.test(tt), tt.slice(0, 120));
    await ctx.close();
  }

  // 14. Log pop-up left open past midnight still saves to the day it showed
  {
    const { ctx, page } = await fresh(browser, { data: { ...S.typical, notes: [] }, time: '2026-12-21T23:59:00Z', hash: '#log' });
    await page.waitForSelector('.sheet');
    await ctx.clock.setSystemTime(new Date('2026-12-22T00:01:00Z'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.click('.sheet [data-kind="flow"][data-v="Light"]');
    ok('the choice still shows as picked after midnight', (await page.getAttribute('.sheet [data-kind="flow"][data-v="Light"]', 'aria-pressed')) === 'true');
    await page.click('.sheet-x');
    await page.waitForTimeout(150);
    const d = await stored(page);
    ok('Log pop-up left open past midnight saves to the day it showed (21 Dec)', d.days['2026-12-21']?.period && !d.days['2026-12-22'], Object.keys(d.days).filter((k) => k > '2026-12-19').join());
    await ctx.close();
  }

  // 15. Phase button on Today: right phase each day of a cycle, and its info pop-up
  {
    const ORDER = ['Menstrual', 'Follicular', 'Ovulatory', 'Luteal'];
    let ovDay = 0; // likely ovulation day, read from the strip while the fertile window is on
    const walk = async (fertileOn) => {
      const all = JSON.parse(JSON.stringify(S.fertile)); // periods start 18 Aug, 15 Sep, 13 Oct, 10 Nov, 8 Dec
      all.settings.fertile = fertileOn;
      all.notes = [];
      all.lastBackup = '2027-03-01T10:00:00.000Z';
      const { ctx, page } = await fresh(browser, { data: all });
      const seen = [];
      const wrong = [];
      for (let d = 1; d <= 57; d++) {
        const day = new Date(Date.UTC(2026, 11, 8 + d - 1, 10));
        const key = day.toISOString().slice(0, 10);
        const data = { ...all, days: Object.fromEntries(Object.entries(all.days).filter(([k]) => k <= key)) };
        await ctx.clock.setFixedTime(day);
        await page.evaluate(([k, x]) => localStorage.setItem(k, JSON.stringify(x)), [KEY, data]);
        await page.goto(URL + '#today');
        await page.reload();
        await page.waitForSelector('.screen');
        const shown = await page.evaluate(() => ({
          phase: document.querySelector('.phase-btn')?.textContent.replace(/\s*i$/, '').replace(/ phase$/, '') || null,
          strip: document.querySelector('[aria-label^="Cycle strip"]')?.getAttribute('aria-label') || '',
          period: !!document.querySelector('[data-action="period-ended"]') || /On your period/.test(document.querySelector('.today-card .pill')?.textContent || ''),
        }));
        const today = +(shown.strip.match(/today is day (\d+)/) || [])[1];
        const ov = fertileOn ? +(shown.strip.match(/likely ovulation day (\d+)/) || [])[1] : ovDay;
        if (fertileOn && d === 14) ovDay = ov;
        seen.push(shown.phase);
        if (today !== d && d <= 56) wrong.push(`day ${d}: strip says today is day ${today}`);
        let want;
        if (d > 56) want = null;
        else if (d <= 5) want = 'Menstrual';
        else if (fertileOn && Math.abs(d - ov) <= 1) want = 'Ovulatory';
        else want = d <= ov ? 'Follicular' : 'Luteal';
        if (shown.phase !== want) wrong.push(`day ${d} (ovulation day ${ov}): shows ${shown.phase}, expected ${want}`);
      }
      const order = seen.filter(Boolean).map((x) => ORDER.indexOf(x));
      const forwards = order.every((x, i) => i === 0 || x >= order[i - 1]);
      await ctx.close();
      return { seen, wrong, forwards };
    };
    let r = await walk(true);
    ok('phase on each day of a 28-day cycle: Menstrual, Follicular, Ovulatory (3 days around ovulation), Luteal', !r.wrong.length, r.wrong.slice(0, 4).join('; '));
    ok('phase only ever moves forwards through the cycle', r.forwards, r.seen.join(','));
    ok('Ovulatory shows on exactly 3 days', r.seen.filter((x) => x === 'Ovulatory').length === 3, r.seen.join(','));
    ok('no phase shown once the cycle is over twice its usual length', r.seen[56] === null && r.seen[55] === 'Luteal', `day 56: ${r.seen[55]}, day 57: ${r.seen[56]}`);
    r = await walk(false);
    ok('fertile window turned off: never says Ovulatory', !r.seen.includes('Ovulatory') && !r.wrong.length, r.wrong.slice(0, 3).join('; ') || r.seen.join(','));

    // Ovulatory centre matches the calendar's "likely ovulation" day
    {
      const { ctx, page } = await fresh(browser, { data: { ...S.fertile, notes: [] }, hash: '#calendar' });
      const calOv = await page.getAttribute('.cal-day[aria-label*="likely ovulation"], [data-action="select-day"][aria-label*="likely ovulation"]', 'aria-label').catch(() => '');
      await page.goto(URL + '#today');
      const strip = await page.getAttribute('[aria-label^="Cycle strip"]', 'aria-label');
      const ov = +(strip.match(/likely ovulation day (\d+)/) || [])[1];
      const ovDate = new Date(Date.UTC(2026, 11, 8 + ov - 1)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
      ok('Today strip and Calendar agree on the likely ovulation day', calOv.includes(ovDate), `calendar: "${calOv}", strip: day ${ov} (${ovDate})`);
      await ctx.close();
    }

    // The info pop-up
    const { ctx, page } = await fresh(browser, { data: { ...S.onPeriod, notes: [] }, hash: '#calendar' });
    await page.goto(URL + '#today');
    const btn = (await page.textContent('.phase-btn')).replace(/\s*i$/, '').trim();
    await page.click('.phase-btn');
    let title = await page.textContent('.phase-card h1').catch(() => '');
    ok('phase button opens a pop-up about that phase', (await page.isVisible('.phase-card')) && title.trim() === btn, `button "${btn}", pop-up "${title}"`);
    ok('phase pop-up explains the phase and has a "Got it" button', (await page.textContent('.phase-card')).length > 80 && (await page.isVisible('.phase-card [data-action="close-phase"]')));
    ok('phase pop-up puts focus on "Got it"', (await page.evaluate(() => document.activeElement?.textContent.trim())) === 'Got it');
    await page.click('.phase-card p >> nth=1');
    ok('tapping inside the phase pop-up keeps it open', await page.isVisible('.phase-card'));
    await page.click('.phase-card [data-action="close-phase"]');
    ok('"Got it" closes the phase pop-up', !(await page.isVisible('.phase-card')));
    await page.click('.phase-btn');
    await page.mouse.click(8, 8); // the dimmed area above the card
    ok('tapping outside the phase pop-up closes it', !(await page.isVisible('.phase-card')));
    await page.click('.phase-btn');
    await page.goBack();
    await page.waitForTimeout(200);
    ok('pressing Back closes the phase pop-up', !(await page.isVisible('.phase-card')));
    ok('no script errors around the phase pop-up', !page.errors.length, page.errors.join('; '));
    await ctx.close();
  }

  // 16. Food: ideas for today, shopping list ticks, own items, days, sharing
  {
    const { ctx, page } = await fresh(browser, { data: { ...S.onPeriod, notes: [] }, hash: '#today' });
    await page.click('nav a[href="#food"]');
    await page.waitForSelector('.food-screen');
    ok('Food tab opens the Food screen and is marked as current', (await page.getAttribute('nav a[href="#food"]', 'aria-current')) === 'page');
    const t = await text(page);
    ok('Food shows ideas for today with what they are based on', (await page.locator('.food-item').count()) >= 3 && /Based on you being in your menstrual phase \(day 3\)/.test(t) && /cramps/i.test(t), t.slice(0, 300));
    ok('each idea says how it helps', (await page.locator('.food-item .muted').allInnerTexts()).every((x) => x.length > 30));

    const first = page.locator('[data-input="food-tick"]').first();
    const id = await first.getAttribute('data-id');
    await first.check();
    let st = await stored(page);
    ok('ticking a shopping item saves it', !!(st.food && st.food.ticked && st.food.ticked[id]));
    await page.reload();
    await page.waitForSelector('.food-screen');
    ok('a ticked item stays ticked after reopening', await page.isChecked(`[data-input="food-tick"][data-id="${id}"]`));

    await page.fill('#food-add', 'Hot water bottle');
    await page.click('[data-action="food-add"]');
    ok('an own item can be added to the list', (await text(page)).includes('Hot water bottle'));
    await page.check('[data-input="food-extra"]');
    await page.click('[data-action="food-clear"]');
    st = await stored(page);
    ok('"Clear ticked" unticks items and removes ticked own items', !Object.keys(st.food.ticked).length && !st.food.extras.length && !(await page.isChecked(`[data-input="food-tick"][data-id="${id}"]`)));

    await page.click('[data-action="food-days"][data-v="3"]');
    ok('shopping list can cover 3 days', (await stored(page)).food.days === 3 && (await text(page)).includes('Based on the next 3 days'));

    await page.evaluate(() => { navigator.share = async (d) => { window.__shared = d.text; }; });
    await page.check('[data-input="food-tick"] >> nth=0');
    const tickedName = (await page.locator('.shop-item.done b').first().innerText()).trim();
    await page.click('[data-action="food-share"]');
    const shared = await page.evaluate(() => window.__shared || '');
    ok('Share list sends the items still to buy', shared.startsWith('Shopping list') && !shared.includes('- ' + tickedName + '\n') && shared.split('\n- ').length > 3, shared);

    await page.fill('#food-add', 'Tissues');
    await page.press('#food-add', 'Enter');
    ok('Enter in "Add something else" adds the item', (await stored(page)).food.extras.some((x) => x.text === 'Tissues'));

    // Log opened while on Food keeps Food underneath and goes back to it
    await page.goto(URL + '#food');
    await page.waitForSelector('.food-screen');
    await page.click('nav a[href="#log"]');
    await page.waitForSelector('.sheet');
    ok('Log opened from Food shows Food underneath', await page.isVisible('.food-screen'));
    await page.click('[data-action="sheet-close"] >> nth=-1');
    await page.waitForTimeout(200);
    ok('closing Log goes back to Food', (await page.evaluate(() => location.hash)) === '#food' && (await page.isVisible('.food-screen')));
    ok('no script errors on the Food screens', !page.errors.length, page.errors.join('; '));
    await ctx.close();
  }
  // A damaged backup can't break the Food tab
  {
    const { ctx, page } = await fresh(browser, { data: { ...S.typical, food: { extras: [null, { id: 'a', text: 'Ok item' }, { text: 7 }], ticked: ['x'], days: 'lots' } }, hash: '#food' });
    ok('Food tab still shows with damaged saved food data', (await page.locator('.food-item').count()) >= 3 && (await text(page)).includes('Ok item'));
    const { ctx: ctx2, page: page2 } = await fresh(browser, { data: { ...S.typical, food: { extras: 'oops', ticked: null } }, hash: '#food' });
    ok('Food tab still shows when saved extras are not a list', (await page2.locator('.food-item').count()) >= 3 && !page.errors.length && !page2.errors.length, [...page.errors, ...page2.errors].join('; '));
    await ctx.close();
    await ctx2.close();
  }

  // 17. Food agrees with Today on the phase, and a damaged backup can't break Food
  {
    // Food's phase matches the Today phase button on every day of a cycle
    const DESC = { 'Your body is losing': 'menstrual', 'Energy is rising': 'follicular', 'Energy is at its peak': 'ovulatory', 'Your body uses a little more': 'luteal', 'Your period is on its way': 'pms', 'A good mix': 'general' };
    const FITS = { Menstrual: ['menstrual'], Follicular: ['follicular'], Ovulatory: ['ovulatory'], Luteal: ['luteal', 'pms'], none: ['general'] };
    const compare = async (all, start, dayNums) => {
      const { ctx, page } = await fresh(browser, { data: all });
      const wrong = [];
      for (const n of dayNums) {
        const day = new Date(Date.parse(start + 'T10:00:00Z') + (n - 1) * 86400000);
        const key = day.toISOString().slice(0, 10);
        await ctx.clock.setFixedTime(day);
        await page.evaluate(([k, x]) => localStorage.setItem(k, JSON.stringify(x)), [KEY, { ...all, days: Object.fromEntries(Object.entries(all.days).filter(([k]) => k <= key)) }]);
        await page.goto(URL + '#today');
        await page.reload();
        await page.waitForSelector('.screen');
        const today = await page.evaluate(() => (document.querySelector('.phase-btn')?.textContent || '').replace(/\s*i$/, '').replace(/ phase$/, '').trim() || 'none');
        await page.click('nav a[href="#food"]');
        await page.waitForSelector('.food-screen');
        const desc = await page.evaluate(() => document.querySelector('.food-screen .card p.muted.small')?.textContent || '');
        const food = Object.entries(DESC).find(([w]) => desc.startsWith(w))?.[1] || desc.slice(0, 30);
        if (!FITS[today].includes(food)) wrong.push(`day ${n}: Today says ${today}, Food says ${food}`);
      }
      await ctx.close();
      return wrong;
    };
    const cyc = { ...JSON.parse(JSON.stringify(S.fertile)), notes: [], lastBackup: '2027-06-01T10:00:00.000Z', notePromptFor: 'x' };
    let wrong = await compare(cyc, '2026-12-08', Array.from({ length: 58 }, (_, i) => i + 1));
    ok('Food and Today agree on the phase every day of a 28-day cycle', !wrong.length, wrong.slice(0, 3).join('; '));
    const early = JSON.parse(JSON.stringify(cyc));
    delete early.days['2026-12-11'];
    delete early.days['2026-12-12'];
    wrong = await compare(early, '2026-12-08', [4, 5, 6]);
    ok('Food and Today agree after a period that ended earlier than usual', !wrong.length, wrong.join('; '));
  }
  for (const [label, food] of [['extras not a list', { extras: 'milk' }], ['an empty extra', { extras: [null] }], ['ticks not a list', { ticked: 'x' }]]) {
    const file = path.join(tmp, 'broken-food.json');
    fs.writeFileSync(file, JSON.stringify({ app: 'cycle-app', ...S.typical, food }));
    const { ctx, page } = await fresh(browser, { data: { ...S.typical, notes: [] }, hash: '#settings' });
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-action="restore"]')]);
    await chooser.setFiles(file);
    await page.waitForTimeout(250);
    await page.goto(URL + '#food');
    await page.waitForTimeout(200);
    ok(`restoring a backup with a damaged shopping list (${label}): Food still opens`, (await page.isVisible('.food-screen')) && !page.errors.length, page.errors.join('; '));
    await ctx.close();
  }

  // 18. Spotting on the calendar, and Today once today is logged
  {
    const { ctx, page } = await fresh(browser, { data: S.spotting, hash: '#calendar' });
    const cell = (k) => page.evaluate((key) => {
      const b = document.querySelector(`[data-date="${key}"]`);
      return { cls: b.className, label: b.getAttribute('aria-label'), badge: !!b.querySelector('.cal-badge'), bg: getComputedStyle(b.querySelector('span')).backgroundColor };
    }, k);
    const plain = await cell('2026-12-15');
    ok('a spotting day is marked on the calendar (fill, small drop, read out as spotting)', plain.cls.includes('spotting') && plain.badge && plain.label.includes('spotting') && plain.bg !== 'rgba(0, 0, 0, 0)', JSON.stringify(plain));
    const fert = await cell('2026-12-05');
    ok('spotting in the fertile window still shows as spotting and is read out as both', fert.cls.includes('spotting') && /spotting/.test(fert.label) && /fertile/.test(fert.label), JSON.stringify(fert));
    const ov = await cell('2026-12-08');
    ok('the likely ovulation mark wins over spotting', ov.cls.includes('ovulation') && !ov.cls.includes('spotting'), JSON.stringify(ov));
    ok('calendar legend explains spotting', /Spotting/.test(await page.textContent('.legend')));
    await page.click('[data-date="2026-12-15"]');
    await page.waitForTimeout(150);
    ok('the day card for a spotting day says spotting', /spotting/i.test(await page.locator('.card', { hasText: '15 Dec' }).last().innerText().catch(() => '')), await text(page).then((t) => t.slice(-200)));
    await ctx.close();
  }
  {
    const { ctx, page } = await fresh(browser, { data: S.loggedAfterPeriod, hash: '#today' });
    const t = await text(page);
    ok('period ended yesterday but today is already logged: no "Still on your period?"', !/Still on your period/i.test(t) && (await page.isVisible('text=Edit today\'s log')), t.slice(0, 300));
    await page.click('text=Edit today\'s log');
    await page.waitForSelector('.sheet');
    ok('"Edit today\'s log" opens today in the Log pop-up', /today|21 Dec/i.test(await page.textContent('.sheet-date')), await page.textContent('.sheet-date'));
    await page.click('.sheet-x');
    await ctx.close();
  }
  {
    const { ctx, page } = await fresh(browser, { data: { ...S.longCycle, notes: [] }, hash: '#today' }); // day 12 of 40: "In between"
    const before = await text(page);
    await page.goto(URL + '#log/2026-12-21');
    await page.waitForSelector('.sheet');
    await page.click('.sheet-x');
    await page.waitForTimeout(200);
    const untouched = await text(page);
    await page.goto(URL + '#log/2026-12-21');
    await logSteps(page, { moods: ['Calm'] });
    await page.goto(URL + '#today');
    const after = await text(page);
    ok('buddy says "Nothing to log yet" before logging, even after opening and closing Log', /Nothing to log yet/.test(before) && /Nothing to log yet/.test(untouched) && !(await stored(page)).days['2026-12-21']?.flow, untouched.slice(0, 400));
    ok('buddy says "All logged for today" after logging', /All logged for today/.test(after), after.slice(0, 300));
    await ctx.close();
  }

  // Once today is logged, Today stops asking her to log today
  {
    const cases = {
      'on her period': S.onPeriod,
      'period ended yesterday, a mood logged today': S.loggedAfterPeriod,
      'period ended yesterday, spotting logged today': (() => { const d = JSON.parse(JSON.stringify(S.loggedAfterPeriod)); d.days['2026-12-21'] = { period: false, flow: 'Spotting', symptoms: [], moods: [], note: '' }; return d; })(),
    };
    for (const [label, data] of Object.entries(cases)) {
      const { ctx, page } = await fresh(browser, { data: { ...data, notes: [] }, hash: '#today' });
      const asks = await page.evaluate(() => [...document.querySelectorAll('.screen button, .screen h2')].map((x) => x.textContent.trim()).filter((t) => /^(Log today|Yes, log today|Still on your period)/i.test(t)));
      const edit = await page.isVisible('text=Edit today\'s log');
      ok(`today already logged (${label}): offers "Edit today's log", not "Log today…"`, !asks.length && edit, asks.join(', ') || 'no "Edit today\'s log" button');
      await ctx.close();
    }
  }
  // 19. Today's main button in the days after a period, and nothing saved by accident
  {
    const base = { ...S.onPeriod, notes: [] }; // period 19 to 21 Dec
    const seen = [];
    for (const n of [1, 2, 7, 8]) {
      const day = new Date(Date.UTC(2026, 11, 21 + n, 10));
      const { ctx, page } = await fresh(browser, { data: base, time: day.toISOString() });
      seen.push(await page.evaluate(() => [...document.querySelectorAll('.screen button, .screen h2')].map((x) => x.textContent.trim()).find((t) => /^(Still on your period\?|Log today|Log period started)$/.test(t)) || '?'));
      await ctx.close();
    }
    ok('after a period: asks "Still on your period?" the next day, "Log today" for a week, then "Log period started"', seen.join('|') === 'Still on your period?|Log today|Log today|Log period started', seen.join(' | '));
  }
  {
    const d = JSON.parse(JSON.stringify(S.onPeriod));
    d.notes = [];
    d.days['2026-12-21'].flow = 'Heavy';
    const { ctx, page } = await fresh(browser, { data: d, time: '2026-12-22T10:00:00Z' });
    await page.click('text=Yes, log today');
    await page.waitForSelector('.sheet');
    const picked = await page.$$eval('.sheet [data-kind="flow"][aria-pressed="true"]', (x) => x.map((e) => e.dataset.v).join());
    await page.click('.sheet-x');
    await page.waitForTimeout(200);
    const day = (await stored(page)).days['2026-12-22'];
    ok('"Yes, log today" starts with yesterday\'s flow and closing saves it', picked === 'Heavy' && day?.period && day.flow === 'Heavy', `picked ${picked}, saved ${JSON.stringify(day)}`);
    await ctx.close();
  }
  {
    const { ctx, page } = await fresh(browser, { data: { ...S.typical, notes: [] } });
    await page.click('text=Log period started');
    await page.waitForSelector('.sheet');
    const pressed = await page.$$eval('.sheet [data-kind="flow"][aria-pressed="true"]', (x) => x.map((e) => e.dataset.v).join());
    ok('"Log period started" opens with no bleeding option picked (not even None)', pressed === '', pressed);
    await page.click('.sheet-x');
    await page.waitForTimeout(200);
    ok('"Log period started" closed without picking anything starts no period', !(await stored(page)).days['2026-12-21']?.period);
    await page.click('text=Log period started');
    await page.click('.sheet [data-kind="flow"][data-v="Spotting"]');
    await page.click('.sheet-x');
    await page.waitForTimeout(200);
    const day = (await stored(page)).days['2026-12-21'];
    ok('picking Spotting there saves spotting, not a period, and still offers "Log period started"', day?.flow === 'Spotting' && !day.period && (await page.isVisible('text=Log period started')), JSON.stringify(day));
    await ctx.close();
  }

  // Reminders to log, with a pretend timer (https://timer.test) and push service
  {
    const d = JSON.parse(JSON.stringify({ ...S.typical, profile: { name: 'Sam', from: 'Alex', msg: '' } }));
    delete d.days['2026-12-21'];
    const KEYS = 'cycle-reminder-v1';
    // Opens the app with reminders available, keeping a list of what the timer is told
    const withTimer = async (data, options = {}) => {
      const { ctx, page } = await fresh(browser, { data });
      const calls = [];
      const timer = { up: true, calls };
      await ctx.route('https://timer.test/**', async (r) => {
        if (!timer.up) return r.abort();
        const q = r.request();
        if (q.method() !== 'OPTIONS') calls.push({ method: q.method(), id: q.url().split('/r/')[1], body: q.postDataJSON() });
        return r.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'PUT, DELETE', 'Access-Control-Allow-Headers': 'Content-Type' } });
      });
      await page.addInitScript(pretendPush, options);
      await page.reload();
      await page.waitForSelector('.screen');
      return { ctx, page, timer, calls };
    };
    const when = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Europe/London', dateStyle: 'short', timeStyle: 'short' });
    const settle = (page) => page.waitForTimeout(400);

    {
      const { ctx, page } = await fresh(browser, { data: d });
      await page.addInitScript(() => (window.CYCLE_TIMER_URL = ''));
      await page.reload();
      await page.waitForSelector('.screen');
      const t = await text(page);
      await page.goto(URL + '#settings');
      ok('reminders: with no timer address they show nowhere, so emptying it removes them', !t.includes('Want a reminder') && !(await text(page)).includes('Remind me'));
      await ctx.close();
    }

    {
      const { ctx, page, timer, calls } = await withTimer(d);
      ok('reminders: offered on Today', (await text(page)).includes('Want a reminder to log?'));
      await page.click('[data-action="remind-ask"]');
      const pop = await page.locator('.overlay').innerText();
      ok('reminders: she is told what the timer can tell before turning them on', pop.includes('Alex looks after the timer') && pop.includes('never what') && !calls.length, pop);
      await page.click('.phase-card .btn.ghost');
      ok('reminders: Not now leaves them off, and the offer stays', !calls.length && (await text(page)).includes('Want a reminder to log?'));

      timer.up = false;
      await page.click('[data-action="remind-ask"]');
      await page.click('[data-action="remind-on"]');
      await page.waitForSelector('.toast');
      ok('reminders: if the timer cannot be reached, it says so and they stay off', (await page.locator('.toast').innerText()).includes("Couldn't turn on") && !(await page.evaluate((k) => JSON.parse(localStorage.getItem(k))?.on, KEYS)));
      timer.up = true;

      await page.click('[data-action="remind-ask"]');
      await page.click('[data-action="remind-on"]');
      await page.waitForSelector('.toast:has-text("Reminders are on")');
      await settle(page);
      const put = calls.filter((c) => c.method === 'PUT').pop();
      ok('reminders: turning on asks for tonight at 8pm', put && when(put.body.times[0]) === '21/12/2026, 20:00' && put.body.every === 1, JSON.stringify(put));
      ok('reminders: the timer is sent only an address, a key and times', put && Object.keys(put.body).sort().join() === 'endpoint,every,key,times' && !JSON.stringify(put).match(/Sam|Alex|Cramps|Headache/), JSON.stringify(put?.body));
      ok('reminders: the offer goes once they are on', !(await text(page)).includes('Want a reminder to log?'));
      const id = put.id;

      await page.goto(URL + '#log/2026-12-21');
      await page.click('.sheet .tile.flow[data-v="Spotting"]');
      await page.click('.sheet-x');
      await settle(page);
      const skip = calls[calls.length - 1];
      ok('reminders: logging today skips tonight', skip.id === id && when(skip.body.times[0]) === '22/12/2026, 20:00', JSON.stringify(skip));

      const n = calls.length;
      await page.reload();
      await page.waitForSelector('.screen');
      await settle(page);
      ok('reminders: opening the app again the same day sends nothing new', calls.length === n, `${calls.length - n} extra`);

      await page.goto(URL + '#settings');
      await page.click('label[for="when-miss"]');
      await settle(page);
      ok('reminders: "If I miss 3 days" moves it to 3 days after the last log', when(calls[calls.length - 1].body.times[0]) === '24/12/2026, 20:00' && calls[calls.length - 1].body.every === 3);
      await page.click('[data-action="remind-gap"][data-v="5"]');
      await settle(page);
      ok('reminders: 5 missed days moves it on again', when(calls[calls.length - 1].body.times[0]) === '26/12/2026, 20:00' && calls[calls.length - 1].body.every === 5);
      await page.click('[data-action="remind-gap"][data-v="3"]');
      await page.fill('#remind-time', '07:30');
      await page.locator('#remind-time').blur();
      await settle(page);
      ok('reminders: changing the time is passed on', when(calls[calls.length - 1].body.times[0]) === '24/12/2026, 07:30', JSON.stringify(calls[calls.length - 1]));

      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-action="backup"]')]);
      const file = fs.readFileSync(await dl.path(), 'utf8');
      ok('reminders: the phone\'s key and push address are not in the backup', !file.includes(id) && !file.includes('fcm.googleapis') && !file.includes(put.body.key.d));

      timer.up = false;
      await page.click('.switch');
      await settle(page);
      ok('reminders: turning off with no signal stops the push address', (await page.evaluate(() => window.pretend.sub)) === null && !(await page.isChecked('.switch')));
      timer.up = true;
      await page.reload();
      await page.waitForSelector('.screen');
      await settle(page);
      const last = calls[calls.length - 1];
      ok('reminders: and the timer is told to delete it once back online', last.method === 'DELETE' && last.id === id, JSON.stringify(last));
      ok('reminders: no script errors', !page.errors.length, page.errors.join('; '));
      await ctx.close();
    }

    {
      // When my period is due: S.typical's last period started 24 Nov, so the next is due 22 Dec
      const { ctx, page, calls } = await withTimer(d);
      await page.goto(URL + '#settings');
      await page.click('.switch');
      await page.click('[data-action="remind-on"]');
      await page.waitForSelector('.toast:has-text("Reminders are on")');
      await settle(page);
      const n = calls.length;
      await page.click('label[for="when-due"]');
      const pop = await page.locator('.overlay').innerText();
      ok('reminders: the period option first says what the timer can tell', pop.includes('Alex could work out roughly when your period is') && calls.length === n, pop);
      await page.click('.overlay .btn.ghost');
      await settle(page);
      ok('reminders: Not now keeps the old choice', (await page.isChecked('#when-day')) && calls.length === n);
      await page.click('label[for="when-due"]');
      await page.click('[data-action="remind-due"]');
      await settle(page);
      const days = () => { const b = calls[calls.length - 1].body; return b.times.map((t) => when(t).slice(0, 5)).join(' ') + ' then ' + b.every; };
      ok('reminders: period option sends the evenings from the day before until a week after', days() === '21/12 22/12 23/12 24/12 25/12 26/12 27/12 28/12 29/12 then 0', days());
      await page.click('[data-action="remind-lead"][data-v="0"]');
      await settle(page);
      ok('reminders: period option can start on the day', days().startsWith('22/12 '), days());

      await page.evaluate(() => (Math.random = () => 0.99)); // no surprise note pop-up in the way
      await page.goto(URL + '#log/2026-12-21');
      await page.click('.sheet .tile.flow[data-v="Medium"]');
      await page.click('.sheet-x');
      await settle(page);
      ok('reminders: once she logs it, they keep going for the rest of her period', days().startsWith('22/12 23/12 24/12 25/12 18/01'), days());
      await page.goto(URL + '#settings');
      await page.click('#remind-during');
      await settle(page);
      ok('reminders: or not, if that is switched off', days().startsWith('18/01 '), days());

      await page.click('.switch');
      await page.click('.switch');
      ok('reminders: turning them on again with the period option picked says so too', (await page.locator('.overlay').innerText()).includes('roughly when your period is'));
      ok('reminders: no script errors with the period option', !page.errors.length, page.errors.join('; '));
      await ctx.close();
    }

    {
      const { ctx, page, calls } = await withTimer(d);
      await page.click('[data-action="remind-no"]');
      await page.reload();
      await page.waitForSelector('.screen');
      ok('reminders: No thanks hides the offer for good', !(await text(page)).includes('Want a reminder to log?') && !calls.length);
      await page.goto(URL + '#settings');
      await page.click('.switch');
      ok('reminders: the Settings switch explains first and stays off', (await page.isVisible('[data-action="remind-on"]')) && !(await page.isChecked('.switch')));
      await page.click('[data-action="remind-on"]');
      await page.waitForSelector('.toast:has-text("Reminders are on")');
      ok('reminders: the switch shows on', await page.isChecked('.switch'));
      const id = calls[calls.length - 1].id;
      await page.click('[data-action="wipe"]');
      await settle(page);
      ok('reminders: deleting all data turns them off and tells the timer', calls.some((c) => c.method === 'DELETE' && c.id === id) && !(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).on, KEYS)));
      await ctx.close();
    }

    {
      const { ctx, page, calls } = await withTimer(d, { permission: 'denied' });
      await page.goto(URL + '#settings');
      ok('reminders: says so when notifications are blocked on the phone', (await text(page)).includes('Notifications are blocked'));
      await page.click('.switch');
      await page.click('[data-action="remind-on"]');
      await page.waitForSelector('.toast');
      ok('reminders: stay off when notifications are blocked', !(await page.isChecked('.switch')) && !calls.length);
      await ctx.close();
    }
  }

  // 20. A tapped reminder lands on today's Log pop-up, behind the PIN if there is one
  {
    const route = (ctx) => ctx.route('https://timer.test/**', (r) => r.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*' } }));
    {
      const { ctx, page } = await fresh(browser, { data: { ...S.pin, notes: [] } });
      await route(ctx);
      await page.addInitScript(pretendPush, { on: true });
      await page.goto(URL + '#log/2026-12-21');
      await page.reload();
      await page.waitForSelector('.screen');
      const locked = (await text(page)).includes('Enter your PIN');
      for (const k of '1234') await page.click(`[data-action="pin-key"][data-v="${k}"]`);
      await page.waitForTimeout(200);
      ok('reminder opening the app with a PIN: PIN first, then today\'s Log pop-up', locked && (await page.isVisible('.sheet')), locked ? 'no Log pop-up after the PIN' : 'PIN was not asked');
      await ctx.close();
    }
    {
      const { ctx, page } = await fresh(browser, { data: { ...S.typical, notes: [] } });
      await route(ctx);
      await page.addInitScript(pretendPush, { on: true });
      await page.goto(URL + '#calendar');
      await page.reload();
      await page.waitForSelector('.screen');
      await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { open: 'log/2026-12-21' } })));
      await page.waitForTimeout(200);
      ok('reminder tapped while the app is already open: today\'s Log pop-up opens', (await page.isVisible('.sheet')) && /today|21 Dec/i.test(await page.textContent('.sheet-date')));
      ok('no script errors around a tapped reminder', !page.errors.length, page.errors.join('; '));
      await ctx.close();
    }
  }

  // 21. Restoring a backup while reminders are on: they stay on, and the timer follows the restored data
  {
    const due = { remindWhen: 'due', remindLead: 1, remindDuring: true, remindTime: '20:00' };
    const { ctx, page } = await fresh(browser, { data: { ...S.typical, notes: [], settings: { ...S.typical.settings, ...due } }, hash: '#settings' });
    const puts = [];
    await ctx.route('https://timer.test/**', async (r) => {
      const q = r.request();
      if (q.method() === 'PUT') puts.push(q.postDataJSON());
      return r.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'PUT, DELETE', 'Access-Control-Allow-Headers': 'Content-Type' } });
    });
    await page.addInitScript(pretendPush, { on: true });
    await page.reload();
    await page.waitForSelector('.screen');
    await page.waitForTimeout(400);
    const firstDay = (body) => body && new Date(body.times[0]).toISOString().slice(0, 10);
    const before = firstDay(puts[puts.length - 1]);
    const file = path.join(tmp, 'restore-with-reminders.json');
    fs.writeFileSync(file, JSON.stringify({ app: 'cycle-app', ...S.longCycle, settings: { ...S.longCycle.settings, ...due } }));
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-action="restore"]')]);
    await chooser.setFiles(file);
    await page.waitForTimeout(500);
    const after = firstDay(puts[puts.length - 1]);
    const stillOn = await page.evaluate(() => !!JSON.parse(localStorage.getItem('cycle-reminder-v1') || '{}').on);
    ok('restoring a backup keeps reminders on and moves them to the restored cycle', stillOn && before === '2026-12-21' && after === '2027-01-18', `on: ${stillOn}, first reminder before ${before}, after ${after}`);
    ok('no script errors restoring with reminders on', !page.errors.length, page.errors.join('; '));
    await ctx.close();
  }

  // 22. One prompt card at a time: each way of dealing with a card brings up the next one,
  // and a card that is waiting or hidden is never marked as seen
  {
    const allDue = { ...S.fertile, lastBackup: null, reminderOffered: false }; // backup, reminder offer and note all due
    const backedUp = { ...allDue, lastBackup: '2026-12-20T10:00:00Z' };
    const cards = (page) => page.$$eval('.banner', (x) => x.map((e) => e.querySelector('p b')?.textContent));
    const shown = (page) => page.$$eval('.banner', (x) => x.filter((e) => e.offsetParent).map((e) => e.querySelector('p b')?.textContent));
    const saved = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
    const timer = async (ctx, calls) => {
      await ctx.route(/workers\.dev/, (r) => { calls.push('real timer'); return r.abort(); });
      await ctx.route('https://timer.test/**', (r) => { calls.push(r.request().method()); return r.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'PUT, DELETE', 'Access-Control-Allow-Headers': 'Content-Type' } }); });
    };

    // Chrome offers to install: that card comes before the backup, and once installed the backup card shows
    {
      const { ctx, page } = await fresh(browser, { data: allDue });
      await page.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => Promise.resolve(); window.dispatchEvent(e); });
      await page.waitForTimeout(100);
      const offered = await cards(page);
      await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
      await page.waitForTimeout(100);
      const installed = await cards(page);
      ok('install card comes first; once installed the backup card shows', offered.join() === 'Add Cycle to your home screen' && installed.join() === 'Time for a backup', `${offered} > ${installed}`);
      await ctx.close();
    }
    // Save backup (not Later) brings up the reminder offer, and the backup card stays away after a reload
    {
      const { ctx, page } = await fresh(browser, { data: allDue });
      await page.click('.banner [data-action="backup"]');
      await page.waitForTimeout(200);
      const now = await cards(page);
      await page.reload();
      await page.waitForSelector('.screen');
      const later = await cards(page);
      ok('Save backup on the card brings up the reminder offer, also after a reload', now.join() === 'Want a reminder to log?' && later.join() === now.join(), `${now} / ${later}`);
      await ctx.close();
    }
    // Backup "Later" holds for 30 days, then the backup card is back in front
    {
      const { ctx, page } = await fresh(browser, { data: allDue });
      await page.click('.banner [data-action="dismiss-backup"]');
      const d = await saved(page);
      await ctx.close();
      const r = await fresh(browser, { data: d, time: '2027-01-22T10:00:00Z' });
      ok('backup "Later" brings it back in front after 30 days', (await cards(r.page)).join() === 'Time for a backup', (await cards(r.page)).join());
      await r.ctx.close();
    }
    // Reminder offer: "Not now" in the pop-up and a tap outside it leave the offer; turning reminders on brings up the note card
    {
      const calls = [];
      const { ctx, page } = await fresh(browser, { data: backedUp });
      await timer(ctx, calls);
      await page.addInitScript(pretendPush, {});
      await page.reload();
      await page.waitForSelector('.screen');
      const seen = [await cards(page)];
      await page.click('[data-action="remind-ask"]');
      await page.click('.overlay .btn.ghost');
      seen.push(await cards(page));
      await page.click('[data-action="remind-ask"]');
      await page.mouse.click(5, 5);
      seen.push(await cards(page));
      await page.click('[data-action="remind-ask"]');
      await page.click('.overlay [data-action="remind-on"]');
      await page.waitForTimeout(400);
      seen.push(await cards(page));
      ok('reminder offer stays after "Not now" or a tap outside; turning reminders on brings up the note card', seen.map(String).join(' > ') === 'Want a reminder to log? > Want a reminder to log? > Want a reminder to log? > Feeling good today?', seen.map(String).join(' > '));
      ok('turning reminders on from the card uses only the pretend timer', calls.includes('PUT') && !calls.includes('real timer'), calls.join(', '));
      await ctx.close();
    }
    // Reminders turned on in Settings instead: the offer goes, and the note card gets its turn
    {
      const calls = [];
      const { ctx, page } = await fresh(browser, { data: backedUp, hash: '#settings' });
      await timer(ctx, calls);
      await page.addInitScript(pretendPush, {});
      await page.reload();
      await page.waitForSelector('.screen');
      await page.click('[data-input="remind"]');
      await page.click('.overlay [data-action="remind-on"]');
      await page.waitForTimeout(400);
      await page.goto(URL + '#today');
      await page.waitForSelector('.screen');
      ok('reminders turned on in Settings: Today moves on to the note card', (await cards(page)).join() === 'Feeling good today?' && !calls.includes('real timer'), `${await cards(page)}; timer: ${calls.join(', ')}`);
      await ctx.close();
    }
    // Waiting behind another card, or hidden on small screens, is not the same as seen
    {
      const { ctx, page } = await fresh(browser, { data: allDue });
      await page.goto(URL + '#calendar');
      await page.goto(URL + '#today');
      await page.waitForSelector('.screen');
      const d = await saved(page);
      ok('Today has one card, and the ones waiting behind it are not marked as seen', (await cards(page)).length === 1 && !d.reminderOffered && !d.notePromptFor, `${await cards(page)}; ${JSON.stringify({ reminderOffered: d.reminderOffered, notePromptFor: d.notePromptFor })}`);
      await ctx.close();
    }
    for (const [label, w, h] of [['cover screen', 300, 312], ['200% text', 206, 470]]) {
      const { ctx, page } = await fresh(browser, { data: allDue, w, h });
      const small = await shown(page);
      await page.goto(URL + '#calendar');
      await page.goto(URL + '#today');
      await page.waitForSelector('.screen');
      const d = await saved(page);
      await page.setViewportSize({ width: 412, height: 940 });
      await page.waitForTimeout(150);
      const big = await shown(page);
      ok(`${label}: no prompt card shows or is marked as seen; the main screen then shows the backup card`, !small.length && !d.reminderOffered && !d.notePromptFor && !d.backupNudgeDismissed && !d.lastBackup && big.join() === 'Time for a backup', `small: ${small}; big: ${big}; saved: ${JSON.stringify({ reminderOffered: d.reminderOffered, notePromptFor: d.notePromptFor, backupNudgeDismissed: d.backupNudgeDismissed })}`);
      await ctx.close();
    }
  }

  // 23. Today's greeting: the time-of-day changes, "It's eleven eleven" at 11:11 and 23:11,
  // and it changes while Today stays open without disturbing anything on screen
  {
    const greeting = (page) => page.$eval('.today-header h1', (e) => e.textContent);
    const { ctx, page } = await fresh(browser, { data: S.typical, time: '2026-12-21T00:00:30Z', hash: '#today' });
    const want = [['00:00', 'Good night'], ['05:59', 'Good night'], ['06:00', 'Good morning'], ['11:10', 'Good morning'], ['11:11', "It's eleven eleven"], ['11:12', 'Good morning'],
      ['11:59', 'Good morning'], ['12:00', 'Good afternoon'], ['17:59', 'Good afternoon'], ['18:00', 'Good evening'], ['22:59', 'Good evening'], ['23:00', 'Good night'],
      ['23:10', 'Good night'], ['23:11', "It's eleven eleven"], ['23:12', 'Good night'], ['23:59', 'Good night']];
    const wrong = [];
    for (const [t, g] of want) {
      await ctx.clock.setFixedTime(new Date(`2026-12-21T${t}:30Z`)); // London is on GMT in December
      await page.goto(URL + '#calendar');
      await page.goto(URL + '#today');
      await page.waitForSelector('.today-header h1');
      const got = await greeting(page);
      if (got !== `${g}, Sam`) wrong.push(`${t}: ${got}`);
    }
    ok('greeting is right at every change of time of day, and at 11:11 and 23:11', !wrong.length, wrong.join('; '));
    await ctx.close();
  }
  {
    const { ctx, page } = await fresh(browser, { data: S.typical, time: '2026-07-01T10:11:30Z', hash: '#today' });
    ok('greeting at 11:11 in British Summer Time', (await page.$eval('.today-header h1', (e) => e.textContent)) === "It's eleven eleven, Sam");
    await ctx.close();
  }
  {
    // Open just before 11:11 with a note half typed in the Log pop-up
    const { ctx, page } = await fresh(browser, { data: S.typical, time: '2026-12-21T11:10:30Z', hash: '#today' });
    await page.click('.quick [data-step="3"]');
    await page.waitForSelector('.sheet');
    if (!(await page.$('#note'))) await page.click('[data-action="sheet-note"]');
    await page.fill('#note', 'half typed');
    const state = () => page.evaluate(() => ({ greeting: document.querySelector('.today-header h1').textContent, sheet: !!document.querySelector('.sheet'), note: document.querySelector('#note')?.value, typing: document.activeElement?.id === 'note' }));
    const before = await state();
    await ctx.clock.runFor(45000);
    const during = await state();
    await ctx.clock.runFor(60000);
    const after = await state();
    ok('greeting changes to "It\'s eleven eleven" and back while Today stays open', before.greeting === 'Good morning, Sam' && during.greeting === "It's eleven eleven, Sam" && after.greeting === 'Good morning, Sam', [before, during, after].map((x) => x.greeting).join(' > '));
    ok('the greeting changing leaves the Log pop-up open, the half-typed note and the keyboard as they were', [during, after].every((x) => x.sheet && x.note === 'half typed' && x.typing), JSON.stringify(after));
    ok('no script errors around the greeting', !page.errors.length, page.errors.join('; '));
    await ctx.close();
  }

  return results;
};
