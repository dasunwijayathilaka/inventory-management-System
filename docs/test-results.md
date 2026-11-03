# Test Results — Inventory Management System

**Date:** 2026-10-13 · **Environment:** Node 24, PostgreSQL 16 (user-space cluster), Chromium (Playwright)

## Summary

| Suite | Files | Tests | Result |
| --- | --- | --- | --- |
| API integration (`npm test`) | 6 | **33** | ✅ **33 passed / 0 failed / 0 skipped** (3 consecutive runs) |
| Typecheck (`npm run typecheck`, server + client) | — | — | ✅ 0 errors |
| Production build (`npm run build`) | — | — | ✅ exit 0 |
| Browser E2E (`scripts/e2e-ui.mjs`, production server) | — | 8 checks | ✅ 8/8, exit 0, 0 console errors, 0 page errors |
| Screenshot passes (admin/staff/mobile) | — | 11 shots | ✅ 0 console errors, 0 page errors, 0 unexpected failed requests |
| `npm audit` | — | — | ✅ 0 vulnerabilities |
| gitleaks (per-file, 233 commit-payload files) | — | — | ✅ 0 findings |

### Per-file breakdown (all passing)
| File | Tests | Covers |
| --- | --- | --- |
| `auth.test.ts` | 7 | login, session cookie flags, identical 401s, payload validation, logout revocation, expiry, CSRF, unauthenticated 401s |
| `security.test.ts` | 7 | role matrix, staff/manager/admin denials, admin self-lockout protection, malformed UUID, security headers |
| `items.test.ts` | 6 | CRUD, duplicate SKU, validation, filters/pagination, hard vs soft delete, SKU casing + status filter |
| `movements.test.ts` | 7 | receive audit fields, insufficient-stock 409 with no side effects, adjustment rules, payload shape, inactive/missing item, list/detail, quantity↔latest-movement equality |
| `concurrency.test.ts` | 3 | parallel oversell attempt (5×201 + 5×409, final 0), gap-free audit chain across 12 parallel movements, competing adjustments reconcile |
| `dashboard.test.ts` | 3 | low/out/value math against known fixtures, movement reflected in totals and recency, category counts |

## Evidence

### Integration tests
```
 Test Files  6 passed (6)
      Tests  33 passed (33)
   Duration  ~9–13 s per run
```
Run 1 ✅ · Run 2 ✅ · Run 3 ✅ (stability re-runs after the DASH-01 fixture fix).

### Production runtime (port 3003, `NODE_ENV=production`)
- `GET /` → 200 `text/html`; asset → 200 `text/javascript`; `GET /items` SPA fallback → 200
- Headers: strict CSP (`script-src 'self'`), `nosniff`, `no-referrer`, `X-Frame-Options`
- `GET /api/items`, `/api/dashboard` unauthenticated → **401**
- Login → 201 + session; `/me` → 200
- Full business flow: receive 0→10, issue 10→6, issue ×99 → **409 Insufficient stock**,
  adjustment without reason → 400, adjustment −2 (reason) → 4, item history = 3 movements
- Staff `GET /api/auth/users` → **403**; staff creating a product → **403**
- **Concurrency probe:** 8 parallel issues of 1 against 4 on hand → `201 201 201 201 409 409 409 409`, final quantity **0**

### Browser E2E (headless Chromium against the production build)
`scripts/e2e-ui.mjs` → exit 0, 8/8 checks:
1. UI login ✅ 2. category options loaded from API ✅ 3. product created via modal ✅
4. receive stock reported before+12 ✅ 5. detail page shows new quantity ✅
6. movement in item history ✅ 7. oversell rejected and surfaced in UI ✅
8. audit trail lists newest movement first ✅ — with 0 console errors, 0 page errors.

### Screenshots (`docs/screenshots/`)
- `admin/` — dashboard, items, movements, categories, users + `e2e-receive-success.png`, `e2e-oversell-blocked.png`
- `staff/` — dashboard, items, movements (role-limited navigation)
- `mobile/` — 390×844 dashboard, items, movements (hamburger nav, stacked filters, scrollable tables)

## Flaky-test found and fixed during this run
DASH-01 failed once: the dashboard alert table returns only the **8 most severe** rows, and
rows accumulated by earlier test files in the same run outranked the fixture. Fixed by giving
the fixtures extreme reorder thresholds (100) so they always rank first; re-verified with
3 consecutive green runs. Product behavior was correct — the defect was in the test fixture.
