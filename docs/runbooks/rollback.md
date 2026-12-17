# Rollback runbook

1. Stop new traffic by reverting the Firebase hosting release to the previous known-good version.
2. Deploy the previous immutable backend image digest to `maxi-api`.
3. Keep `maxi-worker` on the previous image if the backend rollback changes schema behavior.
4. Confirm `/api/v1/health`, login, a safe chat request, and the scheduler heartbeat.
5. If the database migration is irreversible, restore the previous database snapshot instead of
   attempting a destructive downgrade.
6. Record the rollback time, image digest, database version, and affected users without wellness
   content.
