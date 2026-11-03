# Test Plan — Inventory Management System

**Objective:** prove that product management, stock movements, audit integrity, low-stock
alerts, dashboard calculations, validation, authorization and concurrent stock updates behave
correctly against a real PostgreSQL database, and that the built SPA works in a real browser.

## Scope
- **In scope:** API business rules, RBAC, CSRF, session handling, validation, dashboard math,
  concurrency/row-locking, production build/runtime, responsive UI, browser E2E flows.
- **Out of scope:** load/stress testing beyond bounded parallel probes, cross-browser matrix
  (Chromium only), visual regression diffing.

## Test levels
| Level | Tool | Target |
| --- | --- | --- |
| API integration (real DB) | Vitest 5 + supertest 7 | `server/tests/*.test.ts`, test DB recreated from migrations per run |
| Static | `tsc --noEmit` (server + client), `vite build` | type safety, production bundle |
| Runtime (production mode) | curl smoke against `node dist/server/index.js` | headers, static/SPA, auth, business rules |
| Browser E2E | Playwright (headless Chromium) | login, catalogue CRUD, receive stock, oversell rejection, audit trail, screenshots |

## Environment
- Isolated databases: `inv03_inventory` (dev/runtime) and `inv03_inventory_test` (tests only,
  dropped and re-migrated by `server/tests/global-setup.ts`)
- Roles under test: `admin`, `manager`, `staff` (plus unauthenticated)
- Rate limits raised in test mode only (`NODE_ENV=test`) so suites cannot throttle themselves

## Entry / exit criteria
- **Entry:** migrations apply cleanly; server + client typecheck; server listening for runtime tests.
- **Exit:** 100% of integration tests pass; typecheck + build exit 0; browser E2E reports 0
  console/page errors and all checks green; security checks (audit + secret scan) recorded.

## Risk-based priorities
1. Stock integrity under concurrency (oversell/negative-stock) — highest business risk
2. Audit trail completeness and ordering (before/after chain)
3. RBAC separation of duties (staff vs manager vs admin)
4. Validation and conflict handling (duplicate SKU, unknown category, inactive item)
5. Dashboard math (low/out/value) against known fixtures
6. Session/CSRF/rate-limit basics
7. Browser rendering + end-to-end happy path and rejection path

## Test data strategy
Tests create their own users/categories/items with unique suffixes (`nextId()`); no reliance on
seed data. Opening quantities are seeded directly via SQL (baseline without audit rows) and every
subsequent change goes through the public movement API so audit assertions are meaningful.
