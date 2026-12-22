# Cycle

A private period tracker that installs from a link and runs fully offline.
Everything she logs is stored only on her phone (browser local storage for this app) and is never sent
anywhere. There is no account. The one online part is an optional reminder timer, which only knows when to
nudge her phone (see Reminders).

## How it's built

Plain HTML, CSS and JavaScript, no build step. GitHub Pages serves the files as they are.

- `index.html`, `style.css`: the page and its look (pastel pink and purple, Nunito font, dark mode)
- `js/app.js`: screens (setup, Today, Calendar, Log, Food, History, Settings, Notes to future me, PIN)
- `js/cycle.js`: prediction maths, learned from her own logged periods
- `js/food.js`: food ideas for today and the shopping list
- `js/store.js`: saving on the phone, backup and restore
- `js/reminders.js`: reminders to log a day
- `sw.js`: offline support, updates and the reminder notification
- `timer/`: the small online timer behind reminders, a Cloudflare Worker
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

## Food

The Food tab suggests about 5 foods to eat today and a shopping list for the next 3, 5 or 7 days.
Each food says how it helps. The ideas are based on:

- her cycle phase and day, from the same predictions as Today
- anything she logged today, such as cramps, a low mood or heavy flow
- things she logged at the same point in at least 2 past cycles. Early in the cycle these are matched
  by cycle day, and later on by days before the next period.

The shopping list keeps the same picks all week, so ticks stay put. Ticks clear after 7 days.
She can add her own items and share the list.

## Reminders

She can turn on a reminder to log her day, in Settings or from a one-time offer on Today. It's off until she does.
She picks a time, and one of:

- **Every day.**
- **If I miss a few days:** after 2, 3, 5 or 7 days in a row without a log.
- **When my period is due:** each evening from the day it's due, or 1 or 2 days before, until she logs it. It stops a
  week after it was due. It can keep going through her period.

Days she has logged are skipped. The notification never mentions periods, whichever she picks.

**How it works.** A web page can't wake a phone at a set time by itself, so a small timer (`timer/worker.js`) does it.
When reminders are on, the app tells the timer the phone's push address, a signing key made on the phone, the times to
remind her, and whether to repeat after the last one. Logging a day takes that day out of the times. The push it sends
is empty; the words are in `sw.js`.

**Privacy.** The timer is never told her name or anything she logs, and keeps no history or request logs. Whoever owns
the Cloudflare account could work out whether she has logged that day and, with the period option, roughly when her
period is. The app says so before she turns either on. Google's push service sees that her phone got a push, and when.
Turning reminders off deletes the timer's copy. So does not opening the app for 60 days, or running out of times.

**Setting up the timer.** In Cloudflare, create a Worker from this repository, named `cycle-timer`, with `timer` as the
root directory. Then put its `workers.dev` address in `TIMER_URL` in `js/reminders.js`. While that is empty, reminders
don't show in the app. Changes in `timer/` go live when they reach `main`. If the app moves to a new address, change
`APP_ORIGIN` in `timer/wrangler.jsonc`.

**Clock changes.** Daily reminders repeat in steps of exactly 24 hours, so after the clocks change a reminder can be an hour
out until she next opens the app, which sets it right.
