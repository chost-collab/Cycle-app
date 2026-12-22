# Checks

Two sets of automatic checks run on every push to `main` and on every pull request (`.github/workflows/tests.yml`).

## Prediction maths

`cycle.test.mjs` checks `js/cycle.js`, the prediction maths, and needs nothing installed.
`run-all-timezones.sh` runs it in 7 time zones.

    node --test tests/cycle.test.mjs
    ./tests/run-all-timezones.sh

## Reminders

`reminders.test.mjs` checks when the next reminder is due, in the same 7 time zones.
`timer.test.mjs` checks the online timer (`timer/worker.js`) with a pretend clock and push service.

    node --test tests/reminders.test.mjs tests/timer.test.mjs

## The app in a browser

`browser/` drives the real app in Chromium. It has three parts:

- **layout:** every screen at the Flip7 FE main and cover screen sizes, plus two other phones, at bigger text sizes (100–200%), in light and dark. Each screen is checked for text spilling out, sideways overflow, buttons overlapping or hidden, pop-ups that can't be reached, and contrast.
- **journeys:** setup, logging, calendar, the phase button and its pop-up, notes and the note prompt, the PIN, backup and restore, the gift link, the backup reminder, reminders to log, deleting, and midnight.
- **updates:** first open, offline use, and two updates published a few minutes apart. These are served with the same 10-minute caching as GitHub Pages.

To install Playwright once and run the checks:

    npm install --no-save --no-package-lock playwright@1.63.0 && npx playwright install chromium
    node tests/browser/run.cjs            # everything, about 3 minutes
    node tests/browser/run.cjs layout     # or: journeys, updates

Screenshots of failing screens are saved to `tests/browser/out/`. In GitHub Actions they are attached to the run as "failing-screens".

Test data is in `browser/data.cjs`. It uses made-up names only.
