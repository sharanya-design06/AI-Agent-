# Maxi – Frontend UI

React + TypeScript + Vite + Tailwind CSS implementation of the UI design from the
**MAXI Website Workflow and Implementation Specification** (Section 8, Page-by-Page Specification).

This is a **design/UI build**: all data is mocked in the browser (`src/mock.ts`, `src/store.tsx`)
so every page is clickable without a backend. Route names, page fields, buttons, validations and
behaviours follow the specification.

## Run it

```bash
npm install
npm run dev
```

## Sign-in

Sign-in is real and talks to the back end (see the root README to start it). In development
`npm run dev` proxies `/api` to `http://localhost:8000`, so the session cookies work.

Only the account screens are connected so far: register, verify email, login, forgot/reset
password, counsellor activation, two-factor, reactivate, onboarding completion, change password,
deactivate and delete. Mood, journal, reminders, to-dos, routines, consents and chat still use mock
data (`src/mock.ts`) until their phases.

## Pages implemented

- **Guest (G-1…G-9):** `/`, `/about`, `/help` (works as a standalone help page), `/register`,
  `/verify-email/sent`, `/verify-email?token=`, `/login`, `/forgot-password`, `/reset-password`,
  `/privacy`, `/terms`
- **User (U-1…U-15):** `/onboarding`, `/home` (companion + chat + proposal/crisis/suggestion cards + mic),
  mood check-in dialog, `/mood`, `/coping/breathing`, `/coping/grounding`, `/journal`, `/journal/new`,
  `/journal/:id`, `/assistant/reminders` (natural-language quick add), `/assistant/todos`,
  `/assistant/routines`, `/privacy-centre` (consents / what Maxi learned / sharing / my data),
  `/settings`, `/reactivate`, Help Now panel (global)
- **Counsellor (C-1…C-5):** `/activate`, `/2fa/setup`, `/2fa`, `/counsellor`,
  `/counsellor/clients/:grantId`, `/counsellor/settings`
- **Admin (AD-1…AD-6):** `/admin`, `/admin/accounts`, `/admin/counsellors`, `/admin/content`,
  `/admin/audit`, `/admin/health`

## Design system

- Calming palette (violet `maxi` + teal `calm` on warm cream) defined as Tailwind v4 `@theme` tokens
  in `src/index.css`, with reusable `btn-*`, `card`, `field`, `chip` utilities.
- **Maxi companion** (`src/components/Companion.tsx`): animated SVG with the 8 spec actions
  (greet, listen, think, comfort, encourage, celebrate, guide_breathing, rest) plus idle,
  each with a text status line and `prefers-reduced-motion` support.
- Mobile-first (320 px+), 44×44 px touch targets, visible focus rings, labelled form fields,
  `aria-live` announcements, keyboard-reachable Help Now on every page.
- The disclaimer "Maxi is an AI companion, not a doctor or therapist" appears on `/`, `/about`,
  the chat and the Privacy centre, as required.

## Spec behaviours modelled in the mock

- Role-based route guards (`src/guards/RequireRole.tsx`) incl. the `?next=` allow-list (`src/guards/routes.ts`).
- Crisis card demo in chat (Tele-MANAS 14416 / 112, message "not stored"), consent-gated chat
  and mic, agent proposal cards with Confirm/Dismiss.
- BR-validations where visible in the UI: mood 1–5 + max 3 tags + 5/day, journal 10k chars,
  reminder parse-confirm flow, 2FA code format, counsellor 14-char passwords, admin suspend
  reason codes, "<10" aggregate masking, etc.
