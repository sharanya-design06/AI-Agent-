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
| 1–8   | Accounts → AI → … → pilot          | Not started |

The deployed site is a **front-end demo on mock data**. There is no real login, storage or AI yet,
so do not enter personal information and do not rely on it for crisis support.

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
backend refuses to start otherwise. Outside `ENV=development` the `DATABASE_URL` must require TLS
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

### 2. Run with Docker Compose (database + API)

```bash
docker compose up --build        # PostgreSQL 16 on :5432, API on :8000
curl http://localhost:8000/api/v1/health
```

### 3. Run the front end

```bash
cd frontend
npm ci
npm run dev                      # http://localhost:5173
```

Demo logins on the mock UI: any password; an email containing `admin` or `coun` opens the admin or
counsellor screens, anything else opens the student screens.

## Commands

### Back end (`backend/`, Python 3.12)

```bash
python3.12 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
ruff check . && ruff format --check .    # lint
mypy                                     # types (strict)
pytest                                   # tests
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

## Assumptions added during the build (continuing the spec's A-nn list)

| ID   | Decision (by the project owner)                                                              |
| ---- | -------------------------------------------------------------------------------------------- |
| A-27 | The front end stays on **React 19**, although the spec's stack line says React 18.           |
| A-28 | Charts stay as the small hand-written SVG components instead of **Recharts**.                |
| A-29 | UI text moves to i18n **per feature**, as each page is connected to the real back end.       |
| A-30 | Deployments are **manual and need the owner's approval** after each change.                  |
