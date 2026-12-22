# v2-release-tick

The scheduled release engine. Not deployed anywhere yet.

## What one run does
1. POST only, with header `x-tick-secret` equal to `V2_TICK_SECRET` (compared in constant time). If the variable is unset or empty every request is refused (fail closed).
2. Reads owners in pages of 100 (at most 20 pages) from `v2_release_tick_batch`. Only owners that already have release state, which a first valid device-signed check-in creates, are listed. The tick never arms an owner. Time is the database clock.
3. Per owner, under a short lease (`v2_release_tick_claim`), runs `releaseMachine` and does: send owner reminders, then save the decision with a compare-and-set (`v2_release_tick_apply`), then notify nominees. Release is only `v2_release_owner`, which re-checks the hold window, a delivered hold reminder, and any newer refused check-in. One owner failing is counted and the rest continue.
4. Repeating a run changes nothing unless something is due. After an outage a run enters the hold window, never `released`, so release is never earlier than 90 + 14 = 104 days after the last check-in at the defaults.

The hold length (14 days) lives only in the one-row table `v2_release_config`.

Reminders go through `ReminderProvider` (sms, push, email) and ops alerts through `OpsProvider`. Only dev log adapters exist; they report `delivered=false`, so with no real provider nothing can ever reach `released`. Logs hold the channel and kind only, never a phone number, message or document name.

## Device and kit changes (migration 0038)
After the release pass the same run calls `v2_apply_due_changes` (the ONLY thing that applies a pending phone removal or Recovery Kit replacement once its 72 hours are up) and then sends, through the same providers, the alerts for changes that were requested or have taken effect. An alert is marked done only when a provider confirms delivery, so undelivered alerts are retried; dev log providers never confirm. Repeating a run changes nothing. See `../v2-device`.

## Env var names
`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `V2_TICK_SECRET`.

## Suggested schedule
Every 15 minutes, for example `*/15 * * * *` calling this function with the secret header (pg_cron + pg_net, or host cron).

## Tests
`cd apps/mobile && npm test` (pure logic with fakes). The real-database check-in test is separate: see `supabase/tests/checkin_e2e.test.ts`.
