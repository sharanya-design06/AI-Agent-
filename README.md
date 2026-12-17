# Maxi – Virtual Wellness Companion

Maxi is a virtual wellness companion website for college students: an animated, friendly AI
companion for mood tracking, guided coping (breathing, grounding, journaling) and a daily
assistant (reminders, alarms, to-dos, routines).

> Maxi is an AI companion, **not a doctor or therapist**. It never diagnoses and never comments
> on medication. In a crisis call Tele-MANAS **14416** or **112**.

**The single source of truth is [SPEC.docx](SPEC.docx)** (MAXI Website Workflow and Implementation
Specification). Read it, and its Appendix B, before changing anything. The build follows the phases
in its Section 15, in order.

## Status

| Phase | Name                               | State       |
| ----- | ---------------------------------- | ----------- |
| 0     | Project setup                      | Done        |
| 1     | Accounts and security              | Done        |
| 2     | Core data models                   | Done        |
| 3     | AI therapist with safety gate      | Done        |
| 4     | Role dashboards and Privacy centre | Done        |
| 5     | Assistant, scheduler and push      | Done        |
| 6     | Voice analysis and polish          | Done        |
| 7     | Testing and hardening              | Done        |
| 8     | Deployment and consented pilot     | In progress |

**Real today:** registration, email verification, login, sessions, password reset, two-factor for
counsellors and admins, invitations, deactivation, suspension and account deletion, with the
encryption service behind them. **Still mock data:** mood, journal, reminders, to-dos, routines,
consents, chat and everything else in the student app (Phases 2–6), so do not enter personal
information beyond what the account needs, and do not rely on Maxi for crisis support yet.

> The live site on Firebase is still the Phase 0 build, which has no back end. The Phase 1 front
> end needs the API (login would fail without it), so it must not be deployed on its own.

## Repository layout

```
frontend/   Vite + React + TypeScript (strict), React Router, TanStack Query, react-i18next
            src/pages  src/components  src/companion  src/api  src/i18n  src/guards
backend/    FastAPI, SQLAlchemy 2, Alembic, Pydantic v2
            app/api  app/core  app/models  app/schemas  app/services
            app/safety  app/agent  app/scheduler  app/cli  alembic/  tests/
docker-compose.yml   PostgreSQL 16 + backend
.env.example         every environment variable (spec Section 17.1)
SPEC.docx            the specification
```

## Setup

### 1. Environment variables

```bash
cp .env.example .env
```

Fill in the secrets. Generate each one with:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

`JWT_SECRET`, `MASTER_KEK` and `HMAC_PSEUDONYM_KEY` must each be at least 32 characters; the
backend refuses to start otherwise (it also refuses if the KEK cannot wrap and unwrap a test key). Outside `ENV=development` the `DATABASE_URL` must require TLS
(`?sslmode=require`). Never commit `.env`.

| Variable                                                    | Purpose                                         |
| ----------------------------------------------------------- | ----------------------------------------------- |
| `ENV`                                                       | `development`, `staging` or `production`        |
| `FRONTEND_ORIGIN`                                           | Allowed CORS origin and link base               |
| `DATABASE_URL`                                              | PostgreSQL connection string                    |
| `JWT_SECRET`                                                | Signing key for access tokens                   |
| `MASTER_KEK`, `KEK_VERSION`                                 | Key-encryption key and its current version      |
| `HMAC_PSEUDONYM_KEY`                                        | Pseudonymous `user_ref` and tombstone hashes    |
| `LYZR_API_KEY`, `LYZR_AGENT_ID`, `LYZR_BASE_URL`            | Lyzr agent access (server only, Phase 3)        |
| `SMTP_HOST/PORT/USER/PASSWORD`, `MAIL_FROM`                 | Transactional email (Phase 1)                   |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`    | Web Push (Phase 5)                              |
| `POSTGRES_USER/PASSWORD/DB`                                 | Docker Compose database only; not read by the app |

### 2. Run with Docker Compose (database + mail catcher + API)

```bash
docker compose up --build        # PostgreSQL 16 :5432, Mailpit :8025, API :8000
curl http://localhost:8000/api/v1/health
```

Every email Maxi sends (verification, reset, invitations) appears at <http://localhost:8025>.
The first start also creates a `maxi_test` database for the back-end tests.

Create the first admin (the password is prompted for, never passed on the command line):

```bash
docker compose exec backend python -m app.cli create-admin --email you@example.com
```

Then sign in at `/login`; you are taken to `/2fa/setup` to enrol an authenticator app and save the
recovery codes.

### 3. Run the front end

```bash
cd frontend
npm ci
npm run dev                      # http://localhost:5173, proxies /api to http://localhost:8000
```

Register a student, open the verification link from Mailpit, and log in. Counsellors are invited
from an admin account (`POST /api/v1/admin/counsellors`; the page for it arrives in Phase 4).

## Commands

### Back end (`backend/`, Python 3.12)

```bash
python3.12 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
ruff check . && ruff format --check .    # lint
mypy                                     # types (strict)
pytest                                   # tests (need PostgreSQL: docker compose up -d db)
pytest --cov=app.core --cov=app.services --cov-fail-under=80   # the CI coverage gate
pip-audit --skip-editable                # dependency audit
alembic upgrade head                     # apply migrations (needs DATABASE_URL)
alembic revision --autogenerate -m "..." # create a migration
```

### Front end (`frontend/`, Node 22)

```bash
npm run lint            # ESLint
npm run format          # Prettier (write)   |  npm run format:check
npm run typecheck       # tsc, strict
npm test                # Vitest
npm run build
npm audit --audit-level=high
```

## CI and deployment

- [ci.yml](.github/workflows/ci.yml) runs lint, type-check, tests, `pip-audit` and `npm audit`
  on every push and pull request.
- [firebase-deploy.yml](.github/workflows/firebase-deploy.yml) publishes the front-end demo to
  Firebase Hosting. It runs **only when triggered by hand** (GitHub → Actions → *Deploy to Firebase
  Hosting* → *Run workflow*), after the project owner has approved the change.

Conventions: each phase is committed as `phase-N: <summary>`. Use the exact route, table, column,
enum, role and error-code names from the specification.

Phase 8 deployment and recovery artifacts are in [docs/runbooks/](/workspaces/AI-Agent-/docs/runbooks/)
and the consented-pilot materials are in
[docs/pilot-materials.md](/workspaces/AI-Agent-/docs/pilot-materials.md). Actual staging,
production and pilot execution remain owner-gated because they require cloud credentials and
human consent.

## Breach response

On a suspected breach, notify the project owner within 24 hours, preserve only the minimum
content-free audit evidence, revoke affected credentials or keys, and assess whether affected
users and the Data Protection Board of India must be notified under applicable law. The response
must never include wellness content in notifications or logs.

## Assumptions added during the build (continuing the spec's A-nn list)

| ID   | Decision (by the project owner)                                                              |
| ---- | -------------------------------------------------------------------------------------------- |
| A-27 | The front end stays on **React 19**, although the spec's stack line says React 18.           |
| A-28 | Charts stay as the small hand-written SVG components instead of **Recharts**.                |
| A-29 | UI text moves to i18n **per feature**, as each page is connected to the real back end.       |
| A-30 | Deployments are **manual and need the owner's approval** after each change.                  |
| A-31 | The "password must not contain the email name" rule (BR-02) applies when that name is 4+ characters; shorter names would reject almost every password. |
| A-32 | Rate limits (SEC-06) are held in memory, which fits the single-instance pilot. A second instance needs a shared store, and a restart clears them. |
| A-33 | The CSRF cookie is handed out on the first response to any client (the spec lists no token endpoint). Cookies are `Secure` everywhere except `ENV=development`, where plain-http localhost is allowed. |
| A-34 | After the password step, counsellors and admins hold a 10-minute, HttpOnly "password step done" cookie that works only for the 2FA endpoints. No session exists until the TOTP step succeeds. |
| A-35 | `deletion_tombstones` moved from Phase 2 into Phase 1 because TC-16 requires the tombstone. `/me/export`, `/consents` and `/trusted-contact` stay in Phase 2 with their tables. |
| A-36 | A wrong password on a sensitive action (change password, deactivate, delete) returns `400 VALIDATION_ERROR` with the field, not `401`, so the page can show it inline without ending the session. |
| A-37 | The live Firebase site stays on the **Phase 0 demo** (mock data). The real front end is deployed together with the hosted API in Phase 8, because login cannot work without it. |
