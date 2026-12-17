# Scheduler recovery runbook

1. Check `maxi-worker` logs and the `system_heartbeats` row for `scheduler`.
2. If the heartbeat is older than two minutes, restart `maxi-worker`.
3. Confirm exactly one worker instance is running. Multiple workers must not be used for this
   pilot without a distributed lock design.
4. Run `run_once` once and confirm due reminders are locked, delivered once, and rescheduled.
5. Verify the heartbeat is fresh and notification logs contain only status and kind.
6. If a reminder remains due, inspect its `next_fire_at` and status before changing it manually.
