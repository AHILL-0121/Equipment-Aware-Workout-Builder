# CoachPlan Performance Documentation

Consolidated from the project's existing `PERFORMANCE.md` verification report and subsequent source optimizations. All timings below are **actual measured observations** from that report; no unmeasured percentages are claimed.

---

## 1. Implemented Optimizations

### Frontend Optimizations
- **Persistent Portal Shell:** `AppShell.tsx` keeps the sidebar and session mounted across in-portal navigation instead of remounting a timed full-screen overlay (`RouteTransitionOverlay.tsx` was removed).
- **Real Route Prefetch & Pending States:** Next.js App Router links prefetch routes in production and render `loading.tsx` / inline placeholders instead of an artificial `900 ms` click delay timer.
- **TanStack Query Caching & Deduplication:** `CoachPlanProvider.tsx` shares the session and role dashboard in memory (`staleTime: 30s` default, `refetchInterval: 60s`), `exerciseOptions` caches verified exercises for `60s`, and mutations invalidate only affected query keys (`dashboard`, `roster`, `exercises`, `versions`).
- **On-Demand Code Splitting:** Shared Recharts components load lazily via `DeferredCharts.tsx`; account creation forms mount inside modals on demand.
- **Asset & Font Optimization:** Unused starter SVGs (`file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg`) were removed. `next/image` serves responsive portraits with `loading="eager"` on `PersonaAvatar` and `/login` portal cards to avoid LCP lazy-load warnings.
- **Memoization in Trainer Forms/Builder:** `TraineeIntakeForm.tsx` and `builder/page.tsx` memoize equipment outage sets and filtered exercise pools (`useMemo`) to avoid redundant recalculations during inline edits.
- **Gym-Themed Loader:** `GymLoader.tsx` uses lightweight local SVG animations respecting `prefers-reduced-motion`; full-screen overlay covers sign-in, session setup, and workout draft generation rather than every sidebar click.

### Backend & Database Optimizations
- **Compact Admin Overview (`?summary=true`):** Aggregates account totals in SQL, limits recent admin audit events to 8, skips historical plan snapshots, and checks conflicts only when equipment is marked unavailable.
- **Paginated Roster (`GET /api/admin/roster`):** Uses SQL window counts, excludes archived accounts, supports `include_choices=true` to return active coaches and suggested IDs in the same request, and uses partial index `ix_roster_name_code` (Alembic revision `da6f521906ab`).
- **Narrower Queries & Eager Loading:** Uses `selectinload`/`joinedload`/`contains_eager` and `defer(User.password_hash)` to eliminate N+1 queries and avoid fetching password hashes unnecessarily.
- **Optional Trainer Catalogue Load:** `GET /api/trainer/dashboard?include_catalogue=false` lets the Trainer Portal fetch `/api/exercises` separately through the cached query.
- **Connection Pooling:** Shared SQLAlchemy pool (`pool_size=5`, `max_overflow=3`, `pool_pre_ping=True`, `pool_use_lifo=True`, `prepare_threshold=None`).
- **Advisory Lock Scope:** Slow external ML calls run *outside* `pg_advisory_xact_lock(160061)` so other users are not blocked while waiting on external inference.

---

## 2. Measured Browser Navigation Timings (Historical Snapshot)

Environment: Headless Chrome on Windows against separate snapshots, local FastAPI, and disposable PostgreSQL databases. Measured click → first animation frame with updated URL and visible main heading (excluding a 350 ms inter-click interval).

| Measurement | Original | Updated |
| --- | ---: | ---: |
| First development click to People, initial run | 4,317 ms | 2,112 ms |
| First development click to Exercise library, initial run | 1,664 ms | 1,926 ms |
| Development repeat median, 6 warm clicks | 171.5 ms | 175.5 ms |
| Production repeat median, 6 warm clicks | 29 ms | 37 ms |
| Development repeat median, 18 warm clicks | 287 ms | 167 ms |
| Production repeat median, 18 warm clicks | 44 ms | 26 ms |

*Notes:* Development builds occasionally showed slow frames (including one 1,218 ms warm click). The 6-click sample did not show a consistent warm speedup; results vary with machine load, compilation, and cache state. During the updated 21-click runs, the browser fetched choices, first roster page, and exercises once each with zero redundant session, login, or dashboard calls on sidebar clicks.

---

## 3. Measured FastAPI + Supabase Timings (Historical Snapshot)

Environment: Authenticated FastAPI `TestClient` against the configured Supabase PostgreSQL database inside a rollback transaction. Median of 3 warm requests (includes DB network latency + app processing; excludes browser and public HTTP path).

| Admin Request | Median | `SELECT` Statements | JSON Bytes |
| --- | ---: | ---: | ---: |
| Original full dashboard | 3,694 ms | 16 | 26,337 |
| Updated full dashboard | 2,155 ms | 9 | 26,337 |
| Updated overview (`?summary=true`) | 1,227 ms | 4 | 4,051 |

Single admin login observations were `1,052 ms` before and `1,072 ms` after (no login speedup is claimed). These measurements reflect a small dataset and are **not** a load test.

---

## 4. Production Build Observations

- Original isolated production compile stage: `29.2 s` (different cache state).
- Updated isolated production compile stage: `10.0 s`.
- Latest isolated clone build (Next.js `16.5.2` Turbopack, PR #3 verification): compiled in `13.4 s`, TypeScript in `9.8 s`, `18/18` static pages generated in `1,315 ms`.

---

## 5. Expected / Unmeasured Improvements & Remaining Limits

- **Not yet load-tested:** Concurrent multi-trainer/multi-trainee throughput under high load has not been benchmarked.
- **Session History Growth:** Trainer and trainee dashboards still return permitted session history in one response; pagination will be needed as gyms grow.
- **Image Payload Sizes:** Shared PNG portraits in `frontend/public/images/` (`common-trainer.png.png` and `common-trainee.png.png`) are multi-megabyte files; Next.js Image optimization helps at runtime, and resizing source PNGs would further reduce transfer size (not yet done).
- **Physical Mobile Devices:** Viewport checks used desktop Chrome emulation (`390px`, `820px`, `1440px`), not physical iOS/Android hardware.
