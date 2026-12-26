# CoachPlan frontend

The Next.js App Router, TanStack Query, Motion, Tailwind, React Hook Form, Zod and Recharts pages use the authenticated FastAPI dashboards. The app requires a working API for login and persistence.

1. Follow the [backend setup](../backend/README.md). Use the development seed only on a disposable development database.
2. From this folder, run `npm ci` and create `.env.local` from `.env.example` only if missing.
3. Set `NEXT_PUBLIC_API_URL=http://localhost:8000` without an `/api` suffix, run `npm run dev` and open [the unified login page](http://localhost:3000/login). Use localhost consistently. Sign in with a username or generated ID. The server chooses the role and returns `must_change_password` to gate dashboard queries.
4. Run `npm run lint`, `npx tsc --noEmit` and `npm run build`. The existing Next font integration needs Google Fonts access at build time.

For Vercel, choose `frontend` as the project root. Set `NEXT_PUBLIC_API_URL=/` and `API_INTERNAL_URL` to the HTTPS Render origin. Rebuild after changes. The rewrite in `next.config.ts` forwards only `/api/*`. Set FastAPI's `FRONTEND_URL` to the exact Vercel origin. Never put database credentials or signing secrets in this project.

## Navigation

Each portal keeps the sidebar and session mounted across page changes. The shared loader covers sign-in and session restoration. Link status and inline placeholders handle route transitions, and chart code is fetched on demand. The query client lives in memory. Sign-out clears account data and the current session, and mutations refresh the dashboard and affected lists. Keep the API and browser on the same local hostname.

For local production measurements, use the build command above and start the frontend with `npm run start`. See the [measurements and test coverage](../docs/PERFORMANCE.md).
