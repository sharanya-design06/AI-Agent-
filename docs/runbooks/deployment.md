# Deployment runbook

## Preconditions

- A GitHub environment named `staging` or `production` contains `GCP_SERVICE_ACCOUNT`.
- The repository variable `GCP_PROJECT_ID` identifies the GCP project.
- Secret Manager contains `MAXI_DATABASE_URL`, `MAXI_JWT_SECRET`, `MAXI_MASTER_KEK`,
  `MAXI_HMAC_PSEUDONYM_KEY`, Lyzr credentials, SMTP credentials and VAPID credentials.
- The database is encrypted, has encrypted backups with 30-day expiry, and is in the Indian
  region.

## Release

1. Run the `Phase 8 deploy` workflow manually for `staging`.
2. Confirm the API health endpoint and the worker `/health` endpoint.
3. Run `alembic upgrade head` through the deployment image before traffic is enabled.
4. Run smoke tests, then the full P0 suite.
5. Verify email, Web Push, Lyzr round trip, and the Firebase API rewrite.
6. Promote the same immutable image digest to `production`.

Never edit a secret in the repository. Use Secret Manager version pinning and record the image
digest in the release ticket.
