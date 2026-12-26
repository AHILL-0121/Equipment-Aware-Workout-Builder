# CoachPlan User Guide

Guide to the currently implemented features across the three role-isolated CoachPlan portals.

---

## 1. Signing In (`/login`)

Open [CoachPlan](http://localhost:3000/login). Enter your **User ID or Username** and password, then select **Sign in**. The server opens your assigned workspace automatically. The three previous role links take you to the same form.

You can use a username or an ID such as `ADM101`, `TRAINER101` or `TRAINEE101`. Letter case is ignored for identifiers. Passwords preserve spaces and case. Your sign-in ID appears beneath your name in navigation. The profile ID beside a workout is a separate reference.

If an admin gave you a temporary password, enter it again under **Temporary or current password**. Choose a different password of 10–256 characters, confirm it, and select **Change password and continue**. You can log out instead. A refresh or a direct dashboard link will still require the change. Admins use at least 12 characters for a new password.

If sign-in fails, check your ID and ask the gym admin to check activation or issue a temporary password. Never send a password in chat. Use **Log out** in the header to revoke the session.

---

## 2. Admin Portal (`/admin`)

1. **Overview (`/admin`):**
   - View live trainer/trainee counts, active/inactive totals, operational equipment status, active plan conflicts caused by out-of-service equipment, and recent admin activity.
2. **Equipment Inventory (`/admin/equipment`):**
   - Register new equipment stations or edit total/operational unit counts, zone, and maintenance notes.
   - Toggle equipment between **Available** and **Out of Service**. Marking a station `Out of Service` automatically pauses every `ACTIVE` trainee plan that uses that equipment and displays affected plan IDs.
3. **Exercise Library (`/admin/exercises`):**
   - Search and filter verified exercises.
   - Create or edit exercise entries (name, muscle group, movement pattern, required equipment, minimum experience level, contraindicated injury restrictions, default sets/reps/RPE/rest, coaching cue, safe regression, and verification toggle).
   - Editing or withdrawing verification (`is_verified=false`) automatically pauses affected `ACTIVE` plans.
4. **People & Assignments (`/admin/users`):**
   - Search by ID, name, username, or email; filter by role (`trainer`/`trainee`) or status (`active`/`inactive`); navigate paginated results.
   - **Create Account:** Provision new Trainer or Trainee accounts with a profile ID, name, gender (matched automatically to shared profile imagery), unique username, optional email, and a unique temporary password (10–256 characters). Complete the trainee intake and select the coach. Copy the generated User ID from the confirmation or People. Give the user their temporary password privately.
   - **Assign / Reassign Trainer:** Change a trainee's coach using the inline coach selector.
   - **Edit / Reset Password:** Update metadata or leave password blank to keep it unchanged. Setting a temporary password revokes prior sessions and requires a password change on the next sign-in.
   - **Activate / Deactivate:** Temporarily disable or restore access. Deactivating a trainer with assigned trainees requires choosing a replacement trainer first.
   - **Delete (Archive):** Soft-archives the account, keeps its ID and username reserved, revokes active sessions, and preserves historical workout logs.

---

## 3. Trainer Portal (`/trainer`)

1. **Assigned Trainees (`/trainer`):**
   - View your profile banner, caseload count, pending feedback count, and average adherence.
   - Search trainees by name, username, or ID, and toggle the pending-draft filter.
2. **Updating Preferences & Screening:**
   - Select a trainee to load their **Training preferences** intake form (dropdown/multi-select enums only: gender, experience level, fitness goal, days per week, injury restrictions, and available equipment).
   - A live **compatible verified exercise counter** updates as you toggle equipment and restrictions.
   - Changing any restriction automatically resets the screening checkbox to unchecked; draft generation remains blocked until **I reviewed restrictions with this trainee** is confirmed.
3. **Generating a Workout Draft:**
   - Click **Save and generate draft**. The gym-themed loader appears while the backend filters the live database catalogue and invokes the configured ML or rule-based engine.
   - Upon success, CoachPlan navigates automatically to **Workout Builder (`/trainer/builder`)** with the draft loaded.
   - If no verified exercises match the selected equipment/restrictions, an abstention banner explains why instead of generating an unsafe workout.
4. **Workout Builder (`/trainer/builder`):**
   - Check the **generation method badge** (`ML Recommendation`, `Rule-Based (Dev Mode)`, `Rule-Based Engine`, `Rule-Based (ML Fallback)`, or `Manual Draft`) and **rationale & excluded movements** panel.
   - Switch between day tabs (`Day 1`, `Day 2`, ...) and edit **Sets**, **Reps**, **RPE**, and **Rest (sec)** on any open `DRAFT`.
   - **Add compatible exercise** from the dropdown (pre-filtered to verified, restriction-safe, operational-equipment exercises not already on that day) or click **Remove** (each day requires at least 1 exercise).
   - Use **Create manual draft** (`PlanTools`) to build a schedule from scratch, or **Compare workout versions** to inspect immutable historical snapshots.
   - Actions: **Save draft** (persists edits as a new version), **Approve** (re-validates and publishes as `ACTIVE` to the trainee), **Request revision** (with reason, clones into a new `DRAFT`), or **Reject** (with reason, leaves any existing `ACTIVE` plan untouched).
5. **Equipment & Catalogue (`/trainer/catalog`):**
   - Read-only view of floor equipment availability and verified exercise metadata.
6. **Progress & Feedback (`/trainer/progress`):**
   - Review 6-week Recharts adherence trends, completed vs. missed totals, and the session history feedback queue. Mark trainee feedback reviewed.

---

## 4. Trainee Portal (`/trainee`)

1. **Active Approved Workout (`/trainee`):**
   - Displays your profile card, confirmed restrictions, available equipment chips, assigned coach, weekly schedule strip, and **only** your currently `ACTIVE` trainer-approved plan.
   - If your plan is still in `DRAFT` or `PAUSED` (e.g., due to equipment outage or preference changes), a clear notice explains why no workout is currently active.
2. **Logging Workouts & Feedback:**
   - Check off exercises as you complete today's session.
   - Mark the scheduled session **Completed** or **Missed**.
   - Submit structured post-workout feedback (`difficulty_rating`, `joint_discomfort`, `request_alternative`, `note_category`).
3. **Progress (`/trainee/progress`):**
   - View personal weekly/monthly adherence, consecutive streak, session history, and Recharts completion charts.
4. **Profile & Account Settings:**
   - Update your training preferences (editing constraints automatically pauses your `ACTIVE` plan until your trainer reviews the change).
   - Use **Change password** to rotate your password (10–256 chars; immediately revokes older sessions).
