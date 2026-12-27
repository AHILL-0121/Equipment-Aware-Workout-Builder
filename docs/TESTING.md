# CoachPlan Testing Documentation

Documents available automated tests, verification commands, actual executed results, and items that remain **Blocked**, **Not Tested**, or **Pending**.

---

## 1. Automated Test Suites

### Backend (`backend/tests/`)
| File | Coverage |
| --- | --- |
| `tests/conftest.py` | Safety-guarded fixture requiring `TEST_DATABASE_URL` pointing to disposable local PostgreSQL database named `coachplan_test` (`127.0.0.1`/`localhost`); truncates all 13 `coachplan.*` tables and seeds fresh data per test. |
| `tests/test_unified_auth.py` | Username and sign-in ID, role gate, concurrent creation, retired IDs, reset, rejection cases, refresh rotation and session invalidation. |
| `tests/test_accounts.py` | Admin-only seed invariants, unassigned trainees, account lifecycle (create, duplicate `409`, update, password reset & session revocation, deactivate/reactivate, archive), demo guard. |
| `tests/test_api.py` | Auth/login/refresh/logout/password change, RBAC, trainer reassignment, profile validation, ML adapter contract, immutable version history, session log deduplication & feedback review, inventory outage rollback & pausing, concurrent approval race (`ThreadPoolExecutor` + `Barrier`), adherence rules, and `test_mock_respects_constraints`. |
| `tests/test_contract.py` | JWT expiry, CSRF/Origin checks, secret redaction, manual draft immutable edits & history retention after deactivation, catalogue CRUD, 7-field ML HTTP contract (`httpx.post` mock), OpenAPI `X-CoachPlan` header exposure, disabled ML `503` mode, and browser session restore. |

### Frontend (`frontend/`)
- No automated unit or E2E test runner (Jest, Vitest, Playwright) is configured in `frontend/package.json`.
- Available automated checks: TypeScript (`npx tsc --noEmit`), ESLint (`npm run lint`), and production build (`npm run build`).

---

## 2. How to Run Tests

### Backend `pytest` (requires local `coachplan_test` PostgreSQL DB)
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
$env:TEST_DATABASE_URL = "postgresql://USER:ENCODED_PASSWORD@127.0.0.1:5432/coachplan_test"
$env:DATABASE_URL = $env:TEST_DATABASE_URL
$env:APP_ENV = "test"
$env:JWT_SECRET_KEY = python -c "import secrets; print(secrets.token_urlsafe(48))"
alembic upgrade head
alembic check
python -m pytest -q
```

### Backend Syntax, Lint & Isolated Smoke Checks (no DB needed)
```powershell
cd backend
python -m compileall -q -f app alembic tests
python -m ruff check app tests
```

### Frontend Verification
```powershell
cd frontend
npm ci
npx tsc --noEmit
npm run lint
npm run build
```

---

## 3. Phase 4 local automation

On 26 December 2026, final isolated Phase 4 checks passed: TypeScript (`0`), ESLint (`0`), Next.js production build (`19/19` static pages, including `/change-password`), `34` backend `pytest` tests (`1` Starlette `httpx` deprecation warning, `55.31s`), `23` AI/ML unit tests (`0.228s`), and live FastAPI-to-AI/ML round-trip (`success` & `abstained`). A separate disposable migration rehearsal upgraded from `da6f521906ab` to `f31ac48e2b07` across legacy rows (skipping a `trainer101` collision → `TRAINER102`, preserving `must_change_password=false`), confirmed rollback is blocked while temporary passwords remain, downgraded cleanly after clearing, re-upgraded to `f31ac48e2b07`, and passed `alembic check`. Edge browser checks against the production build passed all `9/9` auth/redirect/password-change assertions with `0` horizontal overflows (`1440×960`, `768×1024`, `390×844`) and `0` console errors, warnings, or page errors. Personal manual verification of all 18 review checklist items was completed by Kalyanakumar M. See the [walkthrough](PHASE4_AUTH.md).

### Historical checks before unified login

| Check | Status | Actual Result |
| --- | --- | --- |
| Backend Python syntax (`compileall`) | **Passed** | 0 syntax errors across `app`, `alembic`, and `tests`. |
| Backend lint (`ruff check app tests`) | **Passed** | 0 errors. *(7 style-only import/typing notices in generated `alembic/` scripts.)* |
| Alembic revision chain & ORM metadata | **Passed** | Single linear head `da6f521906ab` (`c78cc4eaeb32` → `b8c3d592a1e4` → `da6f521906ab`), 13 ORM tables. |
| FastAPI OpenAPI & route count | **Passed** | `50` REST endpoints exposed under `/api`; `/docs` and `/openapi.json` return `200 OK`. |
| Isolated `TestClient` auth & CSRF smoke | **Passed** | Protected endpoints return `401` unauthenticated; missing `X-CoachPlan: 1` header or disallowed `Origin` return `403`. |
| Live-DB read-only workout generation matrix | **Passed** | **67/67 passed** against live Supabase catalogue: `TRN-102` (*Anjana*, bodyweight + `knee_injury` → `EX-008`, `EX-011`, `RULE-BASED (DEV MOCK)`), `TRN-101` (`EX-001`, `EX-004`, `EX-015`, `EX-017`, `EX-019`), `bench`-only abstention, all 5 injury restrictions, 54 `goals × level × days` combinations, out-of-service `409`, unconfirmed `409`, ML fallback `503` vs `RULE-BASED (ML Fallback)`, and friendly `409` when forcing `EX-001` onto `TRN-102`. |
| Frontend `npm ci` (isolated PR clone) | **Passed** | `397` packages installed, `0` vulnerabilities (peer override warnings for `eslint@10` with `eslint-config-next@16.5.2`). |
| Frontend `npx tsc --noEmit` | **Passed** | 0 TypeScript errors. |
| Frontend `npm run lint` | **Passed** | 0 ESLint errors, 0 warnings. |
| Frontend `npm run build` | **Passed** | `18/18` static routes built with Next.js `16.5.2` (Turbopack). |
| Secret & credential scan (frontend + backend) | **Passed** | 0 hardcoded passwords, database URLs, real emails, JWT secrets, or API keys found in committed files. |
| Full `pytest` suite (`test_accounts`, `test_api`, `test_contract`) | **Blocked (current run)** | Requires `TEST_DATABASE_URL` pointing to a local disposable `coachplan_test` PostgreSQL DB. *(Note: historical `PERFORMANCE.md` recorded 19 passing tests on a prior snapshot before the latest `workout_generator` update.)* |
| Docker image build (`backend/Dockerfile`) | **Not Tested** | Not executed in this session. |
| Live external AI/ML service integration | **Not Tested / Pending** | Samson A's ML module/API is not yet connected in `backend/.env`. |
| Automated frontend unit / E2E tests | **Pending** | No test runner configured in `frontend/package.json`. |
| Physical mobile device testing | **Not Tested** | Historical checks used Chrome desktop emulation (`390px`, `820px`, `1440px`). |
| Full interactive E2E browser click-through (live DB) | **Not Tested (latest commit)** | Avoided mutating live Supabase accounts/plans after the `workout_generator` upgrade; requires a disposable dev/test DB. |
