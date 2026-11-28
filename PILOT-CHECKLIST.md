# Next Step pilot: one-page checklist

## Add a staff member (2 minutes)
1. **Admin → Team**: add their name and tick **RM** and/or **Shepherd**. (Skip if they're already listed.)
2. **Admin → Staff access**: type their church email, choose **Staff** (or Admin), pick their team name
   in "linked to", tap **Add**. Linking makes Today and the Monday email show *their* list.
3. Tell them: open the site on their iPhone → enter their email → tap the link or type the 6-digit
   code → Safari **Share → Add to Home Screen**.
4. To remove someone: tap **×** next to their email. They're signed out on their next tap.

## Import the pilot CSV (10 minutes)
1. In Fellowship One, export the pilot people as CSV, **one row per person**, with: Household ID,
   Individual ID, Household Position, First Name, Goes By, Last Name, Birth Date, Status, Email,
   Mobile Phone, Home Phone, Address, City, State, Zip. Save it to Files on your iPhone.
2. **Admin → Export all data** first (a before-picture).
3. **Admin → Import from Fellowship One** → choose the file.
4. Check the column boxes. Each should show its matching column. Fix any that say "Not in file" but
   are in your file.
5. Read the preview: number of households and people, how many were **skipped** (status contains
   Inactive, Deceased or Moved), and the first few households. Wrong? Tap **Cancel** and fix the file.
6. Tap **Import N households**. Then tap **Remove sample data**.
7. Assign an **RM** to each household (Households → filter "No relationship manager") and a
   **Shepherd** to each person.
8. Set **Admin → Pilot settings → Pilot start date** to day one.
9. Re-importing later is safe. It matches on the F1 IDs, updates contact details and adds new people. It
   never changes RMs, shepherds, next steps, notes or touches. It doesn't delete anyone either; do that
   on the household page.

## Each week
- Monday 7 a.m. email goes to every linked staff member. Check **Insights → Pilot scorecard** and the
  **feedback notes**. Export a backup (Admin → Export all data).

## End the pilot (15 minutes)
1. Turn off the Monday email: **Admin → Pilot settings** → switch Off.
2. **Insights**: save the scorecard (screenshot or Safari Share → PDF).
3. **Admin → Export all data (CSV)**. Open the .zip in Files to check it, and store it somewhere
   private (it contains shepherd notes).
4. Read and export the feedback (it's in `feedback.csv` in the zip).
5. Decide: continue or stop. If stopping, **Admin → Delete all pilot data** → type
   `DELETE ALL PILOT DATA` → tap the button. Households, people, next steps, history, touches and
   notes are gone for good. Staff list, team and lists remain.
6. Remove staff access for everyone but you (Admin → Staff access → ×).
7. Optional full shutdown: Supabase → Project Settings → **Pause** or **Delete project**; Vercel →
   project → Settings → **Delete**.
