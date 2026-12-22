#!/bin/sh
# Runs the maths checks in several time zones, including ones with daylight saving
# and ones far from UTC, since dates are worked out in the phone's local time.
# "todo" lines are known problems waiting for a fix; they don't count as failures.
cd "$(dirname "$0")/.."
status=0
for tz in Europe/London America/New_York America/Santiago Australia/Sydney Asia/Kolkata Pacific/Kiritimati Pacific/Pago_Pago; do
  out=$(TZ=$tz node --test --test-reporter=tap tests/cycle.test.mjs tests/food.test.mjs tests/reminders.test.mjs tests/timer.test.mjs 2>&1) || status=1
  printf '%-20s %s\n' "$tz" "$(echo "$out" | grep -E '^# (pass|fail|todo) ' | tr '\n' ' ')"
  echo "$out" | grep -E '^not ok' | grep -v '# TODO' || true
done
exit $status
