// Runs inside the page (passed to page.evaluate). Returns { fail: [...], warn: [...] }
// describing layout problems on the screen as it is shown now.
module.exports = function pageChecks() {
  const fail = [];
  const warn = [];
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const doc = document.scrollingElement;
  const name = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.className && typeof el.className === 'string') s += '.' + el.className.trim().split(/\s+/).join('.');
    const t = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30);
    return t ? `${s} "${t}"` : s;
  };
  // The part of an element actually on show: cut down by any scrolling box it sits in
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    let { left, top, right, bottom } = r;
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const c = e.getBoundingClientRect();
      left = Math.max(left, c.left); top = Math.max(top, c.top);
      right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom);
    }
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  };
  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const rgb = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r, g, b, a };
  };
  // Sticker artwork is decoration: its shapes and letters are not page text.
  const all = [...document.querySelectorAll('#app *')].filter((el) => !el.closest('svg') && visible(el));

  if (doc.scrollWidth > vw + 1) fail.push(`page scrolls sideways (${doc.scrollWidth}px of content on a ${vw}px screen)`);

  // Anything poking out of the side of the screen (only the outermost offender)
  for (const el of all) {
    const r = el.getBoundingClientRect();
    const out = (q) => q.right > vw + 1 || q.left < -1;
    if (out(r) && !(el.parentElement && out(el.parentElement.getBoundingClientRect()))) {
      fail.push(`off the side of the screen: ${name(el)} (${Math.round(r.left)} to ${Math.round(r.right)} of ${vw})`);
    }
  }

  // Containers whose content is wider than they are (e.g. a long word in a note)
  for (const el of all.filter((e) => e.matches('.card, .banner, .screen, .stat, .tiles, .quick, .chips, .buddy, .sheet, .sheet-body'))) {
    const cs = getComputedStyle(el);
    if (cs.overflowX !== 'visible') continue;
    if (el.scrollWidth > el.clientWidth + 2) fail.push(`content wider than its box: ${name(el)} (${el.scrollWidth}px in ${el.clientWidth}px)`);
  }

  // Text spilling out of fixed-size things: buttons, chips, tiles, calendar days, numbers
  for (const el of all.filter((e) => e.matches('button, a, .chip, .stat, .cal-day span, output, .ring-inner, nav.tabs a'))) {
    const r = el.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(el);
    const tr = range.getBoundingClientRect();
    if (!tr.width) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    const v = Math.max(2, fs * 0.2);
    if (tr.right > r.right + 6 || tr.left < r.left - 6 || tr.bottom > r.bottom + v || tr.top < r.top - v) {
      fail.push(`text spills out of ${name(el)} (box ${Math.round(r.width)}x${Math.round(r.height)}, text ${Math.round(tr.width)}x${Math.round(tr.height)})`);
    }
  }

  // Words broken in the middle across two lines ("Sympto-ms"). Hyphenated words may wrap at the hyphen.
  const split = new Set();
  for (const el of all) {
    for (const n of el.childNodes) {
      if (n.nodeType !== 3) continue;
      const re = /[^\s\-/]{4,}/g;
      let m;
      while ((m = re.exec(n.textContent))) {
        const r = document.createRange();
        r.setStart(n, m.index);
        r.setEnd(n, m.index + m[0].length);
        const rows = new Set([...r.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top)));
        if (rows.size > 1 && m[0].length < 20) split.add(`"${m[0]}" in ${name(el).split(' ')[0]}`);
      }
    }
  }
  if (split.size) fail.push(`word broken across lines: ${[...split].slice(0, 5).join(', ')}`);

  const layer = (el) => (el.closest('.overlay') ? 'overlay' : el.closest('.sheet') ? 'sheet' : el.closest('nav.tabs') ? 'nav' : 'page');
  // Bits of text drawn on top of each other (e.g. labels under the cycle strip)
  const texts = all.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && !el.closest('.overlay'));
  const textBox = (el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    const t = r.getBoundingClientRect();
    const v = shown(el);
    const left = Math.max(t.left, v.left), top = Math.max(t.top, v.top), right = Math.min(t.right, v.right), bottom = Math.min(t.bottom, v.bottom);
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  };
  const boxes = texts.map(textBox);
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      if (texts[i].contains(texts[j]) || texts[j].contains(texts[i]) || layer(texts[i]) !== layer(texts[j])) continue;
      const a = boxes[i];
      const b = boxes[j];
      if (a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0) continue;
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      // allow a little line-box slack; real collisions overlap well into the letters
      if (w > 2 && h > Math.min(a.height, b.height) * 0.35) fail.push(`text overlaps text: ${name(texts[i])} and ${name(texts[j])}`);
    }
  }

  // Buttons and links on top of each other (same layer only)
  const taps = all.filter((el) => el.matches('button, a, input, select, textarea'));
  for (let i = 0; i < taps.length; i++) {
    for (let j = i + 1; j < taps.length; j++) {
      const a = taps[i];
      const b = taps[j];
      if (a.contains(b) || b.contains(a) || layer(a) !== layer(b)) continue;
      const ra = shown(a);
      const rb = shown(b);
      if (ra.width <= 0 || ra.height <= 0 || rb.width <= 0 || rb.height <= 0) continue;
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > 1 && h > 1) fail.push(`buttons overlap: ${name(a)} and ${name(b)}`);
    }
  }

  // Buttons placed on top of the page (like the compact Settings gear) must not cover cards or buttons
  const placed = (el) => {
    for (let e = el; e && e.id !== 'app'; e = e.parentElement) if (/absolute|fixed/.test(getComputedStyle(e).position)) return true;
    return false;
  };
  const floating = taps.filter((el) => layer(el) === 'page' && placed(el));
  for (const f of floating) {
    const rf = f.getBoundingClientRect();
    const seenAs = (e) => {
      const cs = getComputedStyle(e);
      return (rgb(cs.backgroundColor)?.a || 0) > 0.1 || parseFloat(cs.borderTopWidth) > 0;
    };
    for (const el of all.filter((e) => e.matches('.card, .banner, .btn') && !e.contains(f) && !f.contains(e) && seenAs(e))) {
      const r = el.getBoundingClientRect();
      const w = Math.min(rf.right, r.right) - Math.max(rf.left, r.left);
      const h = Math.min(rf.bottom, r.bottom) - Math.max(rf.top, r.top);
      if (w > 4 && h > 4) fail.push(`${name(f)} sits on top of ${name(el)}`);
    }
  }

  // A pop-up: its top must never be above the screen; below is fine only if it scrolls
  const ov = document.querySelector('.overlay');
  if (ov) {
    const scrolls = /auto|scroll/.test(getComputedStyle(ov).overflowY);
    const saved = ov.scrollTop;
    ov.scrollTop = 0;
    for (const el of ov.querySelectorAll('button, h1, .note-text, .heart, .chip')) {
      const r = el.getBoundingClientRect();
      if (r.top < -1 || (!scrolls && r.bottom > vh + 1)) fail.push(`can't be reached in the pop-up: ${name(el)}`);
    }
    ov.scrollTop = saved;
  }

  // The Log pop-up (bottom sheet): its top, question and Back/Next must be on screen,
  // and anything that doesn't fit must scroll inside it
  const sheet = document.querySelector('.sheet');
  if (sheet) {
    const sr = sheet.getBoundingClientRect();
    if (sr.top < -1) fail.push(`Log pop-up is taller than the screen (top at ${Math.round(sr.top)}px)`);
    for (const el of sheet.querySelectorAll('.sheet-x, #sheet-q, .sheet-nav button')) {
      const r = el.getBoundingClientRect();
      if (r.top < -1 || r.bottom > vh + 1) fail.push(`off screen in the Log pop-up: ${name(el)} (${Math.round(r.top)} to ${Math.round(r.bottom)} of ${vh})`);
    }
    const body = sheet.querySelector('.sheet-body');
    if (body && body.scrollHeight > body.clientHeight + 2 && !/auto|scroll/.test(getComputedStyle(body).overflowY)) fail.push("Log pop-up content is cut off and can't scroll");
  }

  // The last thing on a screen must not stay hidden behind the tab bar
  const navEl = document.querySelector('nav.tabs');
  if (navEl && visible(navEl) && !sheet) {
    const nr = navEl.getBoundingClientRect();
    const screen = document.querySelector('.screen');
    const lastKid = screen && [...screen.children].filter(visible).pop();
    if (lastKid && doc.scrollHeight > vh) {
      const bottomAtEnd = lastKid.getBoundingClientRect().bottom - (doc.scrollHeight - vh - doc.scrollTop);
      if (bottomAtEnd > nr.top + 1) fail.push(`last item stays hidden behind the tab bar: ${name(lastKid)}`);
    }
  }

  // Text contrast against its background (WCAG AA)
  const lum = ({ r, g, b }) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const bgOf = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const c = rgb(getComputedStyle(e).backgroundColor);
      if (c && c.a > 0.5) return c;
    }
    return rgb(getComputedStyle(document.body).backgroundColor);
  };
  const seen = new Set();
  for (const el of all) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const cs = getComputedStyle(el);
    const fg = rgb(cs.color);
    const bg = bgOf(el);
    if (!fg || !bg) continue;
    const ratio = (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05);
    const size = parseFloat(cs.fontSize);
    const need = size >= 24 || (Number(cs.fontWeight) >= 700 && size >= 18.66) ? 3 : 4.5;
    const key = `${cs.color}|${bg.r},${bg.g},${bg.b}`;
    if (ratio < need && !seen.has(key)) {
      seen.add(key);
      fail.push(`low contrast ${ratio.toFixed(2)}:1 (needs ${need}) on ${name(el)}`);
    }
  }

  // Worth knowing, not a failure
  const small = taps.filter((el) => {
    const r = el.getBoundingClientRect();
    return (r.width < 40 || r.height < 40) && !el.matches('input[type=checkbox], .cal-day');
  });
  if (small.length) warn.push(`small tap targets: ${small.slice(0, 4).map((el) => name(el).slice(0, 30)).join(', ')}`);

  return { fail, warn };
};
