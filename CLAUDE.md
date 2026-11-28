# Next Step: Horizon Church discipleship follow-up (PILOT)

@AGENTS.md

## What this is

"Next Step" is a discipleship follow-up app for Horizon Church that works like a sales CRM.
It is a **pilot**, not a production launch: **8 weeks, ~6 staff, ~40 households**.
Build for that size and keep it simple, safe and easy to delete.

The owner (admin) is non-technical and works from an iPhone. Explain things in plain
language, walk through any account or key setup step by step, and design every screen
mobile-first (390px wide, 44px tap targets, bottom tab bar on phones).

**Source of truth for screens and behavior:** the HTML prototype `next-step-prototype.html`
(provided by the owner in the first build prompt; not committed). The React app ports it
screen-for-screen. When in doubt, match the prototype.

## Product rules

- Each **household** has one **Relationship Manager (RM)**, like an account owner.
- Each **person** can have one **Shepherd**.
- A person can have **several next steps at once**, one of which may be marked **primary**.
- There are **no stages on people or households**. Progress lives on each next step, as a
  status: Engage (interest spotted) → Set (specific ask made) → Land (taking the step) →
  Landed (still connected at 30 days), or Lost.
- A next step's **owner** is its assigned owner, or the person's shepherd if none is set.
- Moving a step into a status sets its follow-up date: Engage +3 days, Set +7, Land +30.
- Every status change is recorded in `step_events` (from, to, when, by whom) by a database
  trigger. Never write to `step_events` from the app.
- Households are "touched" (Call, Text, Coffee…). `households.last_touch_on` is kept in sync
  from `touches` by a trigger. Touch states: due / never / 30+ days quiet / recently touched.
- Fiscal year is July–June (Insights quarters).

## Screens (tabs)

Today (staff: their own list; admins can switch to any person or whole church) · Next steps (board) ·
Households · Insights (pilot scorecard + July–June standard view; usage and feedback admin-only) · Admin (admin only).
The household sheet slides in over any tab and is addressed by `?h=<household id>`.
Header shows a **Pilot** label, a **Feedback** button (also inside the household sheet) and Sign out.

## Stack

- **Next.js 16** (App Router, TypeScript). Next 16 differs from older versions: middleware is
  `src/proxy.ts`, request APIs (`cookies()`, `params`, `searchParams`) are async. Read
  `node_modules/next/dist/docs/` before using an unfamiliar API.
- **Supabase**: Postgres, Auth (email magic link + 6-digit code), row-level security.
  Browser and server use the **publishable** key only. There is **no secret/service key** in the app.
  The weekly email job authenticates to the database with `CRON_SECRET`, which must equal the token
  stored in `private.secrets` (a schema the API can't see); `weekly_digest()` / `claim_digest_run()` check it.
- **Vercel** for hosting and the Monday email (`vercel.json` crons at 12:00 and 13:00 UTC Monday; the
  handler only sends during 7 a.m. America/Chicago, so DST is handled; Hobby crons fire anywhere in the hour).
- Env vars (see `.env.example`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
  `CRON_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`, optional `NEXT_PUBLIC_SITE_URL`.

## Code map

- `supabase/migrations/0001_init.sql`: core tables, triggers, functions, RLS. Paste-able into the SQL Editor.
- `supabase/migrations/0002_pilot_features.sql`: `app_settings` (pilot start, weekly email on/off, time zone),
  `activity` (sign-ins/app opens), `next_steps.log_seconds`, `import_f1()`, `delete_sample_data()`, weekly email functions.
- `supabase/tests/rls_check.sql`: walks every public table as signed-out and non-allowed users (`npm run test:rls`).
- `supabase/seed.sql`: **fake** sample data only (40 households). Idempotent.
- `supabase/templates/magic_link.html`: sign-in email (link + code). Used for "Magic Link" and "Confirm signup".
- `supabase/config.jsonc`: local Supabase only (hook + templates wired for local testing).
- `src/lib/model.ts`: types and pure helpers (status date rules `dueFor`, touch state, fiscal quarters, scorecard, CSV).
- `src/lib/f1.ts`: Fellowship One CSV parsing, column matching, grouping, preview payload.
- `src/lib/digest.ts`: weekly email content + Monday 7 a.m. Central rule. `src/lib/mailer.ts`: SMTP via nodemailer.
- `src/components/LogInterest.tsx`: fast logging form. `src/components/Import.tsx`: admin F1 import.
- `src/app/api/digest/route.ts` (scheduler) and `src/app/api/digest/test/route.ts` (admin "email me now").
- `src/components/Store.tsx`: loads every table client-side (pilot is small), `run()` for writes with optimistic patching + reload.
- `src/components/views/*`: one file per tab. `Sheet.tsx`: household sheet. `Shell.tsx`: header, tabs, feedback.
- `src/app/(app)/layout.tsx`: server gate (signed in **and** on `allowed_staff`, else signed out).
- `src/app/login`, `src/app/auth/confirm`, `src/app/auth/signout`: auth flow.
- `src/app/api/export/route.ts`: admin-only zip of CSVs.
- `SETUP.md`: the owner's step-by-step account and deploy guide. Keep it current when setup changes.

## Data model (public schema)

`team` (RMs/shepherds) · `allowed_staff` (login allowlist: email, role admin|staff, optional link to team) ·
`next_step_types`, `sources` (admin-editable config lists) · `households` · `people` ·
`shepherd_notes` (separate table, 1:1 with people) · `next_steps` · `step_events` · `touches` · `feedback`.
`households.is_sample` marks seed data. `f1_household_id` / `f1_person_id` are reserved for the Fellowship One import.

## Security rules (do not weaken)

- **RLS is on for every table.** Every policy goes through `is_staff()` / `is_admin()`, which check the
  JWT email against `allowed_staff`. Anonymous users have no table access at all.
- Only allowed emails can sign in: the login action checks `email_is_allowed()`, and the
  `hook_before_user_created` Auth hook refuses to create accounts for anyone else. A signed-in user
  who is removed from the list is signed out on the next page load.
- **Shepherd notes are visible only to signed-in staff**, never public, never in URLs or logs.
- Admin-only: team, staff list, config lists, feedback inbox, export, delete-all. Enforced in RLS
  and the database functions, not just hidden in the UI.
- Never commit real congregant data, `.env*` files, or keys. Never add a service/secret key to the app
  without a strong reason; prefer `security definer` functions with explicit admin checks.

## Pilot safeguards

- Admin → **Export all data (CSV)**: `/api/export` returns a zip, one CSV per table plus a readable sheet.
- Admin → **Delete all pilot data**: requires typing `DELETE ALL PILOT DATA`; calls
  `delete_all_pilot_data()` which re-checks admin and the phrase. Deletes households (cascading to people,
  notes, steps, events, touches); keeps staff, team, lists and feedback.
- **Pilot** label in the header; **Feedback** saves a note with the screen it came from.
- There must always be at least one admin (trigger `keep_one_admin`).

## Data policy

Only the owner imports real data, through Admin → Import. Never paste, seed or commit real names.
Test fixtures (`tests/fixtures/`) and seed data must stay obviously fake.

## Working conventions

- Schema changes: add a new numbered file in `supabase/migrations/` (never edit an applied one) and
  tell the owner exactly what to paste into the SQL Editor.
- Keep copy plain and pastoral, as in the prototype. Keep tap targets ≥44px and test at 390px wide.
- Check before handing off: `npm test` (unit), `npx tsc --noEmit`, `npx eslint src tests`, `npm run build`,
  and with local Supabase running: `npm run test:rls` and `npm run test:e2e` (iPhone-sized, see the file header).
- Date rules live only in `dueFor()` (Engage +3, Set +7, Land +30); keep tests in `tests/model.test.ts` in step.
- Local end-to-end testing: `npx supabase start` (Docker) applies the migration and seed; sign-in
  emails land in Mailpit at http://127.0.0.1:54324. Insert a test admin into `allowed_staff` first.
- Develop on the session branch; the owner deploys from `main` via Vercel.

## Roadmap

1. Foundation: schema, RLS, auth, all prototype screens, pilot safeguards, sample data. (done)
2. Next steps, board, Today, Log interest, household page, F1 import, Insights scorecard, weekly email,
   pilot-readiness review. (done) See `PILOT-CHECKLIST.md`.
3. Real data: admin imports the pilot CSV, then removes the sample households.
