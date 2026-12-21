# Cycle

A private period tracker that installs from a link and runs fully offline.
Everything she logs is stored only on her phone (browser local storage for this app).
Nothing is sent anywhere, and there is no account or server.

## How it's built

Plain HTML, CSS and JavaScript, no build step. GitHub Pages serves the files as they are.

- `index.html`, `style.css`: the page and its look (pastel pink and purple, Nunito font, dark mode)
- `js/app.js`: screens (setup, Today, Calendar, Log, History, Settings, Notes to future me, PIN)
- `js/cycle.js`: prediction maths, learned from her own logged periods
- `js/store.js`: saving on the phone, backup and restore
- `sw.js`: offline support and updates
- `manifest.webmanifest`, `icons/`: what makes it installable as an app

## Making a change

1. Edit the files.
2. **Bump `VERSION` in `sw.js`** (for example `v1` to `v2`). Phones only fetch the new version when this changes.
3. Push to `main`. Next time she opens the app online, she sees "Update ready, tap to refresh".

## How predictions work

- Setup asks for her last period start and usual cycle and period length.
- Each logged period refines the averages, using her last 6 cycles with recent ones weighted more.
  With fewer than 3 cycles, her setup guess still counts as one cycle.
- The next period is shown as a range that narrows as her cycles prove regular.
- Ovulation is estimated at 14 days before the next period. The fertile window runs from 5 days
  before to 1 day after. It is an estimate and not reliable as contraception.

## Notes to future me

On a period day she logs for today, there's about a 1 in 3 chance one of her notes appears,
at most once per period. Notes she hasn't opened yet come first.
