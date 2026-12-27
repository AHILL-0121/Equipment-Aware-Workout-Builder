# Phase 4 · How CoachPlan signs a user in

## A short viva answer

“Everyone starts on the same sign-in screen. I enter my username or generated ID and my password. The server finds one account, verifies the password and reads the role from PostgreSQL. New and reset accounts can only manage their sign-in until they choose a new password. The server checks this restriction for every protected request. After the change, old sessions stop working and CoachPlan opens the correct dashboard.”

Before this change the visitor picked a role, opened a separate sign-in page and entered a username and password. The new page removes the role choice. Legacy role links redirect to `/login`.

```mermaid
flowchart TD
  A[Open CoachPlan] --> B{Session restored?}
  B -- No --> C[Enter username or user ID and password]
  C --> D{Valid password and available account?}
  D -- No --> E[Show generic login error]
  E --> C
  D -- Yes --> F[Issue session]
  F --> G{Password change required?}
  B -- Yes --> G
  G -- Yes --> H[Restrict APIs and open change-password]
  H --> I{Current password correct and replacement valid?}
  I -- No --> H
  I -- Yes --> J[Store new hash, clear flag and rotate sessions]
  J --> K{Database role}
  G -- No --> K
  K -- admin --> L[Admin dashboard]
  K -- trainer --> M[Trainer dashboard]
  K -- trainee --> N[Trainee dashboard]
```

## Three identifiers, three jobs

| Example | Purpose |
| --- | --- |
| Internal UUID | Primary key and links between tables. It stays unchanged. |
| `COACH-01` or `TRN-101` | Existing profile code used by rosters, assignments, plans and feedback. The identity API still calls this `userId`. |
| `ADM101`, `TRAINER101` or `TRAINEE101` | Generated sign-in ID, called `user_code` in the database and responses. |

A profile code is entered or suggested in the existing account form. It can overlap another account’s username. Treating it as a second login identifier could select the wrong account. The generated ID has its own reserved format. A username such as `coach.alex` continues to work alongside that ID.

### Generation and migration

Alembic runs `upgrade()` after revision `da6f521906ab`. It locks the users table, counts accounts, adds two columns and creates three counters. Each PostgreSQL sequence starts at 101. Calling `nextval` reserves a distinct number even when requests arrive together. A rolled-back request can leave a gap. Nobody should depend on consecutive numbers.

The database function `coachplan.assign_login_id()` runs automatically on insert and on changes to the relevant identity fields. It selects the sequence by database role, joins the prefix to the next number, skips names already in use and refuses a later ID or role change. It rejects newly selected usernames shaped like a reserved ID, case-insensitively. A pre-existing username of that shape survives and its number is skipped. New trainer and trainee rows start restricted. Deactivation and archiving keep their IDs.

The backfill visits all rows in creation order, breaking ties by UUID. It uses that same generator without treating those updates as new accounts. Each existing account keeps its hash, roles and profile links. The migration checks the number of distinct, collision-free IDs against the initial count. A unique constraint protects the canonical uppercase IDs. All role checks use the stored role.

`downgrade()` first checks for outstanding temporary passwords. Dropping the gate while they exist would enable ordinary login with those credentials, so rollback stops. Otherwise it removes only this revision’s schema objects. See [database operations](DATABASE.md#4-alembic-migration-workflow) for the rehearsal and recovery caveats.

### From the browser to Argon2id

1. `AuthView.submit` reads the visible fields. The client sends the identifier in the existing JSON field `username`. No user-selected role is sent.
2. FastAPI trims the identifier. `login()` compares it with the lowercased username or the uppercase login ID, then locks the matched row. Password spaces and case are preserved.
3. The existing Argon2id verifier reads the salt and cost settings from the stored hash, computes a candidate from the entered password and checks it. No password is decrypted. An unknown identifier still runs verification using a dummy hash. Unavailable accounts and bad credentials get the same error.
4. The server checks activity, archive state and development-only restrictions before issuing cookies. A legacy role parameter can only reject an inconsistent request. It cannot assign a role.
5. `identity()` returns the role, generated ID and password-change flag. The client chooses a destination from this response. A restricted account receives no dashboard bootstrap data.

### Why a URL, reload or old cookie cannot unlock the dashboard

A JWT is a signed token. Its `sub` identifies the user and `sid` identifies a server-side session. `session_user()` checks the access cookie and calls the existing `authenticated()` lookup. That lookup checks the user and the unexpired, unrevoked session row. The new `current()` check rejects restricted accounts with HTTP 403. Every business endpoint uses this dependency directly or through the admin, trainer or trainee role check. Identity, session restore, refresh, password change and logout remain available. Refresh re-reads the same account.

The browser also stops dashboard queries and sends restricted users to `/change-password`. On that screen `submit` compares the two new fields and checks for reuse. The server independently checks confirmation, length, the current password and reuse. A member password must contain 10–256 characters. An admin’s replacement requires 12–256. Existing voluntary password changes remain compatible with the prior two-field API. Confirmation is mandatory for a temporary password and checked whenever supplied.

On success, `change_password()` hashes the replacement with a fresh salt, clears the restriction and revokes every active session for that account. The previous access cookies also fail because their session rows were revoked. It issues fresh cookies and records the existing password-change audit event. That event already supplies a timestamp. An admin reset also revokes sessions and sets the restriction again. The separate production startup protection for a development-only admin remains in place.

## File and function guide

All paths start at the repository root. These descriptions include new functions and changes to existing functions.

### Backend

| File | What to explain |
| --- | --- |
| `backend/alembic/versions/f31ac48e2b07_unified_login.py` | New migration. `upgrade`, `assign_login_id` and `downgrade` implement the generation, backfill and rollback steps above. |
| `backend/app/models/__init__.py` | Maps the two new user fields. `FetchedValue` tells SQLAlchemy to read the generated ID back from PostgreSQL. |
| `backend/app/schemas/__init__.py` | `Change` accepts confirmation. Sensitive fields are omitted from model representations. Account creation does not accept an override for the gate. |
| `backend/app/api/routes/auth.py` | `login` checks either identifier. `identity` carries the routing state. `me` works for restricted users. `change_password` validates, rotates and unlocks. |
| `backend/app/core/dependencies.py` | `session_user` authenticates a session. `current` checks the flag before business access. `permit` still checks the exact database role. |
| `backend/app/services/accounts.py` | `info` returns the ID. `create` sets the first-login flag. `change` sets it again only when an admin assigns a password. |
| `backend/app/api/routes/accounts.py` | The roster search includes `user_code` along with existing profile fields. |

### Web application

| File | What to explain |
| --- | --- |
| `frontend/src/app/login/page.tsx` | Shows the shared sign-in form in place of the three cards. |
| `frontend/src/app/login/admin/page.tsx` | `LegacyLoginPage` redirects the old admin bookmark. |
| `frontend/src/app/login/trainer/page.tsx` | `LegacyLoginPage` redirects the old trainer bookmark. |
| `frontend/src/app/login/trainee/page.tsx` | `LegacyLoginPage` redirects the old trainee bookmark. |
| `frontend/src/app/change-password/page.tsx` | New `ChangePasswordPage` opens the shared view in password-change mode. |
| `frontend/src/app/login/SessionRedirect.tsx` | Waits for session restoration, retries connection errors and shows the form only at the correct destination. |
| `frontend/src/app/login/notebook.module.css` | Places the existing illustration beside the form and above it at narrower widths. |
| `frontend/src/components/auth/RoleLoginView.tsx` | `AuthView` shares the layout and submit handling. `PasswordField` gives each field its own visibility control. The sign-out button can exit a restricted session. |
| `frontend/src/components/providers/CoachPlanProvider.tsx` | `loginAs` stores the returned account. `destination` is derived from the flag and role. `finishPasswordChange` posts the form and replaces cached identity. `createAccount` uses the ID returned by the server. `run` accepts a result-dependent confirmation. |
| `frontend/src/app/page.tsx` | The home redirect follows the shared destination, including restricted sessions. |
| `frontend/src/components/layout/AppShell.tsx` | Keeps workspace content locked during checks, redirects the wrong role and displays the ID in the profile area. |
| `frontend/src/lib/schemas.ts` | Removes role selection from login validation and types the returned ID on both profile types. |
| `frontend/src/components/admin/AdminCreateAccountModal.tsx` | Distinguishes the profile ID from the generated login ID. Explains the temporary password and optional reset. |
| `frontend/src/app/admin/users/page.tsx` | Shows and distinguishes both IDs on roster rows. |

### Tests and documentation

| File | What to explain |
| --- | --- |
| `backend/tests/conftest.py` | Retains the disposable database check. `finish_onboarding` signs in with a generated test password and changes it through the actual endpoint so established-account tests use a normal session. |
| `backend/tests/test_accounts.py` | Exercises first login in lifecycle and restart tests, preserving account and session assertions. |
| `backend/tests/test_contract.py` | Completes the second trainee’s password change before testing profile separation. |
| `backend/tests/test_trainer_progress.py` | Completes the second trainer’s password change before checking visibility. |
| `backend/tests/test_unified_auth.py` | New suite. `trainer` builds synthetic input. `test_both_identifiers_and_database_role` checks all roles. `test_temporary_sessions_and_password_change` checks blocked routes, failure cases, rotation and stale cookies. `test_reset_and_deactivation` checks reset and account status. `test_concurrent_creation_and_retired_ids` uses its nested `submit` helper to create accounts concurrently and check collisions, search and retired IDs. |
| `README.md` | Main sign-in workflow, setup, local revision and current automated results. |
| `backend/README.md` | API expectations and password reset behavior. |
| `frontend/README.md` | Single entry URL and session routing. |
| `docs/API_DOCUMENTATION.md` | Request, response, error and compatibility details. |
| `docs/ARCHITECTURE.md` | Session sequence and server authorization layers. |
| `docs/DATABASE.md` | Database columns, trigger, counters, checks and recovery. |
| `docs/SETUP_GUIDE.md` | Separates local initialization from existing database upgrades. |
| `docs/TESTING.md` | New suite and local verification scope. |
| `docs/USER_GUIDE.md` | Instructions for users and administrators. |
| `docs/PHASE4_AUTH.md` | This walkthrough and exercises. |
| `AI_USAGE.md` | Separates contributor-reported Gemini use and Codex work, keeping prior disclosures. |

## Debugging during the viva

Use local synthetic accounts. Open Developer Tools → Network. Inspect URL, status and timing. Avoid copying passwords, request bodies, cookies, hashes or headers into screenshots, logs or chats.

| Symptom | What to inspect |
| --- | --- |
| Login gives 401 | Confirm the correct username or sign-in ID, exact password, activation and archive status in People. Check the intended database and development mode. A generic error is deliberate. |
| Login gives 422 | Confirm the identifier uses 3–48 allowed characters and the JSON key is `username`. Check validation details without logging the request. |
| Session disappears | Keep `localhost` consistent across services. Verify frontend origin, credentials mode, cookie paths, expiry and revocation. A successful refresh should retry a protected request once. |
| Dashboard gives 403 | Check `must_change_password` via session status and the database role. For writes, check the expected origin and presence of `X-CoachPlan: 1`. |
| Change fails | A 400 indicates an incorrect current password or reuse. A 422 indicates length, missing confirmation or a mismatch. Verify the old password stops working only after success. |
| Account creation gives 409 | Check duplicate username, email or profile ID. Avoid usernames consisting of ADM, TRAINER or TRAINEE followed entirely by digits. |
| Unknown column or missing ID | Confirm `alembic current` reports `f31ac48e2b07` on the intended isolated database. Never fix this by reseeding. |

## Five small live coding exercises

Use a scratch copy or a test file on a disposable database.

1. Write a parameterized test that signs in with a lowercase generated ID surrounded by spaces. Assert the same account and role as the username login.
2. Add a test that sends a trainer login ID with a legacy admin role hint. Expect rejection and no admin overview.
3. Write a table of expected destinations for a guest, a restricted trainee and an unrestricted trainer. Compare them with the provider’s routing expression.
4. Add an assertion that an administrator changing only a display name does not require a new password. Check session status before and after the edit.
5. Add a second local client to the password-reset test. Prove that both original refresh cookies fail and the replacement session still works.
