# Setting up Next Step (pilot): step by step

You can do all of this from an iPhone in Safari. It takes about 45 minutes. You'll create
three free accounts: **Supabase** (database and sign-in), an **email sender**, and **Vercel**
(the website). Do the steps in order. Where it says *copy*, use a notes app as a scratch pad.

> Tip: Supabase's and Vercel's websites are easier with Safari's **aA → Request Desktop Website**.

---

## Step 1: Get the code onto `main`

Vercel publishes the `main` branch. The code is on the branch `claude/relaxed-newton-zbgs64`.
Ask Claude: *"Open a pull request to main"*, then in the GitHub app open it and tap **Merge**.

## Step 2: Create the Supabase project

1. Go to **supabase.com** → **Start your project** → **Continue with GitHub**.
2. Tap **New project**.
   - Name: `next-step-pilot`
   - Database password: tap **Generate a password**, then save it in your iPhone Passwords app.
     (Next Step never needs it, but you'd need it for support.)
   - Region: the one closest to the church.
   - Plan: Free.
3. Tap **Create new project** and wait about 2 minutes.

## Step 3: Create the tables (paste two files)

1. In GitHub, open `supabase/migrations/0001_init.sql` → tap **Raw** → select all → copy.
2. In Supabase: left menu → **SQL Editor** → **New query** → paste → **Run**.
   You should see "Success. No rows returned."
3. Do the same with `supabase/migrations/0002_pilot_features.sql`.
   (Already set up from the first build? Just run this one file. It's safe alongside your existing data.)
4. Optional, for practice: do the same with `supabase/seed.sql` (fake sample data: 40 made-up households).
   You can remove it later with one button.
5. New query. Paste this, **replace the email with yours**, and Run:

   ```sql
   insert into allowed_staff (email, role) values ('you@yourchurch.org', 'admin');
   ```

   Use lowercase. This makes you the admin. Everyone else you add later from the app.

## Step 4: Copy your two keys

In Supabase, tap **Connect** at the top of the project (or **Project Settings → API Keys**).
Copy these into your notes:

- **Project URL**: looks like `https://abcdefgh.supabase.co`
- **Publishable key**: starts with `sb_publishable_`

Do **not** copy the *secret* key. Next Step doesn't use it, and it should never be shared.

## Step 5: Put the website on Vercel

1. Go to **vercel.com** → **Sign Up** → **Continue with GitHub** (Hobby plan is fine for the pilot).
2. **Add New… → Project** → find `chms` → **Import**.
3. Open **Environment Variables** and add two:
   - `NEXT_PUBLIC_SUPABASE_URL` = your Project URL
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = your publishable key
4. Tap **Deploy**. When it finishes, copy the site address, e.g. `https://chms-abc.vercel.app`.

## Step 6: Tell Supabase where the website lives

Supabase → **Authentication → URL Configuration**:

- **Site URL**: your Vercel address (e.g. `https://chms-abc.vercel.app`), with no slash at the end.
- **Redirect URLs** → **Add URL**: `https://chms-abc.vercel.app/auth/confirm`

## Step 7: Use our sign-in email

Supabase → **Authentication → Emails** (Templates). Do this for **both** "Magic Link" and
"Confirm signup":

- Subject: `Your Next Step sign-in link`
- Body: open `supabase/templates/magic_link.html` in GitHub → **Raw** → copy all → paste over
  the existing body → **Save**.

This email has a button **and** a 6-digit code. If the link opens in the wrong app on the
iPhone (for example inside Gmail), staff can type the code on the sign-in screen instead.

## Step 8: Only staff can create accounts

Supabase → **Authentication → Hooks** → **Add hook** → **Before User Created** →
type **Postgres** → schema `public` → function `hook_before_user_created` → **Create**.

Now Supabase itself refuses to create an account for any email that isn't on your staff list.

## Step 9: An email sender (required)

Supabase's built-in email only reaches **members of your Supabase team** and only sends about
**2 emails an hour** ([Supabase docs](https://supabase.com/docs/guides/auth/auth-smtp)), so your staff
wouldn't get their links. Pick one option:

**Option A: Google Workspace (easiest if the church uses Gmail for staff email)**
1. Pick a church Google account to send from (e.g. `nextstep@yourchurch.org`). It needs
   2-Step Verification turned on.
2. Go to **myaccount.google.com/apppasswords** → create one named "Next Step" → copy the 16 letters.
3. Supabase → **Authentication → Emails → SMTP Settings** → turn on **Custom SMTP**:
   - Sender email: that address · Sender name: `Next Step`
   - Host: `smtp.gmail.com` · Port: `587`
   - Username: that address · Password: the 16-letter app password
4. Save. (If your Workspace admin has turned off app passwords, use Option B.)

**Option B: Resend (needs access to the church's domain settings)**
1. **resend.com** → sign up → **Domains → Add domain** → your church domain.
2. Resend shows a few DNS records. Whoever manages the church website or domain adds them. Wait for
   "Verified".
3. **API Keys → Create** → copy it.
4. Supabase SMTP settings: Host `smtp.resend.com`, Port `465`, Username `resend`,
   Password = the API key, Sender `nextstep@yourchurch.org`.

Then in Supabase → **Authentication → Rate Limits**, raise **emails per hour** to about 30.

## Step 10: Sign in and add your team

1. On your iPhone open your Vercel address → enter your email → open the email → tap the button
   (or type the code).
2. Safari **Share → Add to Home Screen** so it opens like an app.
3. **Admin** tab:
   - **Team**: rename the sample names to your real staff (they're fake to start with).
   - **Staff access**: add each staff member's email, choose Staff or Admin, and link them to their
     team name so "my follow-ups" opens to them.

## Step 11: Turn on the Monday email

1. Supabase → **SQL Editor** → New query → paste and Run:
   ```sql
   select value from private.secrets where name = 'cron';
   ```
   Copy the long code it shows.
2. Vercel → your project → **Settings → Environment Variables**, add:
   - `CRON_SECRET` = that long code
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`: the same four values you typed into
     Supabase in Step 9 (for Gmail: `smtp.gmail.com`, `587`, the address, the app password)
   - `EMAIL_FROM` = `Next Step <the same address>`
3. Vercel → **Deployments** → the top one → **⋯ → Redeploy** (new settings only apply after a redeploy).
4. In the app: **Admin → Pilot settings → Email me my weekly list now**. If it arrives, Monday's
   email will too. It goes out every Monday between 7:00 and 7:59 a.m. Central (Vercel's free plan
   only promises the hour). Turn it off with the switch on the same panel.

## During the pilot

- Set **Admin → Pilot settings → Pilot start date** to day one, so the scorecard counts from there.
- Bring in real people with **Admin → Import from Fellowship One** (see PILOT-CHECKLIST.md), then
  tap **Remove sample data**.
- **Export weekly** (Admin → Export all data). The free Supabase plan is not a backup plan.
- Free Supabase projects **pause after a week with no activity**. Daily use keeps it awake. If it
  pauses, open the project in Supabase and tap **Restore**.
- Read the feedback inbox in Admin.
- At the end: Export, then **Delete all pilot data** (type `DELETE ALL PILOT DATA`).

## If something goes wrong

- "That email isn't on the staff list": add it in Admin → Staff access (lowercase).
- No email arrives: check Step 9, then the spam folder. Supabase → **Logs → Auth** shows errors.
- "That sign-in link has expired": links work once, for an hour. Send a new one.
- Signed in but bounced back to sign-in: the email was removed from Staff access.
