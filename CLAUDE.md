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

Today · Next steps (board) · Households · Insights · Admin (admin only).
The household sheet slides in over any tab and is addressed by `?h=<household id>`.
Header shows a **Pilot** label, a **Feedback** button (also inside the household sheet) and Sign out.

## Stack

- **Next.js 16** (App Router, TypeScript). Next 16 differs from older versions: middleware is
  `src/proxy.ts`, request APIs (`cookies()`, `params`, `searchParams`) are async. Read
  `node_modules/next/dist/docs/` before using an unfamiliar API.
- **Supabase**: Postgres, Auth (email magic link + 6-digit code), row-level security.
  Browser and server use the **publishable** key only. There is **no secret/service key** in the app.
- **Vercel** for hosting. Env vars: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  (optional `NEXT_PUBLIC_SITE_URL`). See `.env.example`.

## Code map

- `supabase/migrations/0001_init.sql`: all tables, triggers, functions, RLS. Paste-able into the SQL Editor.
- `supabase/seed.sql`: **fake** sample data only (40 households). Idempotent.
- `supabase/templates/magic_link.html`: sign-in email (link + code). Used for "Magic Link" and "Confirm signup".
- `supabase/config.jsonc`: local Supabase only (hook + templates wired for local testing).
- `src/lib/model.ts`: types and pure helpers ported from the prototype (statuses, touch state, fiscal quarter, CSV).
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

**Fake sample data only** until the owner imports real data in **Prompt 4** (Fellowship One CSV import,
modeled on the prototype's importer). Do not ask for, paste or seed real names before then.

## Working conventions

- Schema changes: add a new numbered file in `supabase/migrations/` (never edit an applied one) and
  tell the owner exactly what to paste into the SQL Editor.
- Keep copy plain and pastoral, as in the prototype. Keep tap targets ≥44px and test at 390px wide.
- Check before handing off: `npx tsc --noEmit`, `npx eslint src`, `npm run build`.
- Local end-to-end testing: `npx supabase start` (Docker) applies the migration and seed; sign-in
  emails land in Mailpit at http://127.0.0.1:54324. Insert a test admin into `allowed_staff` first.
- Develop on the session branch; the owner deploys from `main` via Vercel.

## Roadmap

1. Foundation (this build): schema, RLS, auth, all prototype screens, pilot safeguards, sample data.
2. Prompts 2–3: per the owner.
3. Prompt 4: Fellowship One CSV import of real households (then delete the sample data).
