# Key rotation runbook

1. Create a new KEK in Secret Manager and increment `KEK_VERSION`.
2. Run the key-rewrap job for every `user_keys` row before switching the API to the new version.
3. Verify a wrap/unwrap self-test with the new KEK.
4. Deploy the API and worker with the new `KEK_VERSION`.
5. Confirm encrypted field reads and writes for a test account.
6. Retain the old KEK only until all rows are rewrapped and the rollback window closes.

Never place a KEK or key version in logs, tickets, or source control.
