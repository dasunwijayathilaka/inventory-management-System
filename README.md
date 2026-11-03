# Inventory Management System

<!-- PROJECT03_VISUAL_GALLERY_START -->

<div align="center">

### Modern Inventory Operations, Made Simple

A full-stack inventory platform for managing products, monitoring stock, controlling user access and maintaining auditable inventory movements.

<p>
  <img src="https://img.shields.io/badge/React-Frontend-149eca?style=flat-square&amp;logo=react&amp;logoColor=white" alt="React">
  <img src="https://img.shields.io/badge/TypeScript-Type%20Safe-3178C6?style=flat-square&amp;logo=typescript&amp;logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Express-Backend-333333?style=flat-square&amp;logo=express&amp;logoColor=white" alt="Express">
  <img src="https://img.shields.io/badge/PostgreSQL-Database-4169E1?style=flat-square&amp;logo=postgresql&amp;logoColor=white" alt="PostgreSQL">
  <img src="https://img.shields.io/badge/Tests-33%2F33%20Passing-2ea44f?style=flat-square" alt="33 of 33 automated tests passing">
</p>

</div>

---

### Dashboard Overview

<div align="center">
  <a href="docs/screenshots/admin/dashboard.png">
    <img src="docs/screenshots/admin/dashboard.png" alt="Inventory Management System Admin Dashboard" width="940">
  </a>
  <p><sub>Inventory insights, stock valuation, low-stock monitoring and recent activity</sub></p>
</div>

### Desktop Experience

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/admin/items.png">
        <img src="docs/screenshots/admin/items.png" alt="Product Management Interface" width="430">
      </a>
      <p><strong>Product Management</strong></p>
      <sub>Inventory catalogue, search and stock control</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/admin/movements.png">
        <img src="docs/screenshots/admin/movements.png" alt="Stock Movement Audit Trail" width="430">
      </a>
      <p><strong>Stock Movement Audit</strong></p>
      <sub>Traceable inventory transactions and history</sub>
    </td>
  </tr>
</table>

### Responsive Mobile Experience

<table>
  <tr>
    <td width="33%" align="center">
      <a href="docs/screenshots/mobile/dashboard.png">
        <img src="docs/screenshots/mobile/dashboard.png" alt="Mobile Dashboard" width="245">
      </a>
      <p><strong>Dashboard</strong></p>
    </td>
    <td width="33%" align="center">
      <a href="docs/screenshots/mobile/items.png">
        <img src="docs/screenshots/mobile/items.png" alt="Mobile Product Management" width="245">
      </a>
      <p><strong>Inventory</strong></p>
    </td>
    <td width="33%" align="center">
      <a href="docs/screenshots/mobile/movements.png">
        <img src="docs/screenshots/mobile/movements.png" alt="Mobile Stock Movements" width="245">
      </a>
      <p><strong>Movements</strong></p>
    </td>
  </tr>
</table>

<div align="center">
  <p><strong>Key Capabilities</strong></p>
  <p>Role-Based Access Control &bull; Inventory Tracking &bull; Stock Audit Trails &bull; Overselling Prevention</p>
  <sub>Automated QA verified on 2026-11-03. Results reflect the tested revision.</sub>
</div>

---

<!-- PROJECT03_VISUAL_GALLERY_END -->

## 1. Project Overview

A secure inventory management platform with **server-enforced stock rules**, role-based
authorization, an immutable stock-movement audit trail, low-stock alerts, and dashboard
calculations derived entirely from real database rows. Staff record receipts, issues and
adjustments; managers additionally maintain the product catalogue; administrators own
categories, users and deletion.

This is portfolio project 3 of 10. It reuses the verified engineering patterns of
projects 1 and 2 (Express + Zod + PostgreSQL, React SPA, Vitest integration tests,
headless-browser verification) but has an **independent database, business rules, tests,
and documentation**.

## 2. Features

**Staff**
- Browse and search the product catalogue (SKU, name, location) with category/stock/status filters
- Record **stock-in** (receive), **stock-out** (issue) and **adjustments** (count corrections with a mandatory reason)
- Full per-item movement history with before → after quantities
- Personal audit responsibility: every movement records who performed it

**Manager** — everything staff can do, plus create and edit products.

**Admin** — everything above, plus:
- Category CRUD (deletion blocked while items still reference the category)
- User management (create, change role, activate/deactivate; self-demotion/self-deactivation blocked)
- Product deletion: hard delete for products with no history, **deactivate** (never destroy the audit trail) for products with movements
- Dashboard: active products, stock valuation, low-stock and out-of-stock counts, movements today, stock value by category, low-stock alert table, recent movements

**Server-enforced invariants (never trusted to the client)**
- Stock movements run in a transaction with `SELECT … FOR UPDATE` on the item row, so
  concurrent issues **cannot oversell** (verified by tests firing parallel requests)
- Issues above available stock and adjustments below zero are rejected with 409
- Inactive products cannot receive movements
- Item quantity always equals the latest movement's `quantity_after` (checked by tests)
- Movement ordering uses a monotonic sequence (`stock_movements.seq`) so same-transaction
  rows chain unambiguously (`before` of each row = `after` of the previous row)

**Security properties (tested)**
- Roles `admin` / `manager` / `staff` enforced server-side on every route
- CSRF double-submit custom-header rule, `httpOnly` + `SameSite` session cookies,
  rate-limited auth and API namespaces, strict CSP/referrer/nosniff headers, no `X-Powered-By`
- Zod validation on every body/query/param; UUIDs validated; bounded pagination
- Parameterized SQL everywhere; scrypt password hashing

## 3. Technology Stack

- **Backend**: Node.js 24, Express 5, TypeScript, Zod, pg (parameterized SQL)
- **Frontend**: React 19, Vite 8, react-router, plain CSS (responsive: sidebar collapses to a hamburger below 820px)
- **Database**: PostgreSQL 16 (user-space cluster in this environment)
- **Tests**: Vitest 5 + supertest 7 (API integration against a real PostgreSQL test database), headless Chromium (Playwright) for browser E2E flows, screenshots and console-error checks

## 4. Architecture

```
client/           React SPA (Vite build -> client/dist)
server/
  app.ts          Express app factory (security headers, rate limits, routers)
  index.ts        Entry point; serves API + static SPA in production
  config.ts       Typed env config, fails fast on missing secrets
  db/             Pool, migration runner, seed
  lib/            Validation, errors, password hashing, pagination
  middleware/     requireAuth / requireRole, CSRF, rate limiter
  modules/        auth | categories | items | movements | dashboard
  tests/          Integration tests against a real PostgreSQL test database
migrations/       0001_init.sql, 0002_movement_seq.sql
scripts/          dev runner, browser verification (shoot.mjs, e2e-ui.mjs)
docs/             test plan/cases/results, bug reports, security, API, screenshots
```

Database schema (`migrations/0001_init.sql`):
- `users`, `sessions`, `categories`, `items` (with `quantity`, `reorder_level`, `is_active`),
  `stock_movements` (type, quantity, delta, `quantity_before`, `quantity_after`, reason,
  note, `performed_by`, monotonic `seq`), `schema_migrations`
- Movement types: `receive` (+quantity), `issue` (−quantity), `adjustment` (±delta with reason)

## 5. Prerequisites

- Node.js ≥ 20.19 (verified on Node 24)
- PostgreSQL 16 (this workspace uses a user-space cluster started by `tools/postgres/start.sh`)

## 6. Installation and Setup

```bash
npm ci                 # reproducible install from package-lock.json
cp .env.example .env   # then fill in local values (never commit .env)
npm run migrate        # apply migrations to DATABASE_URL
npm run seed           # create demo accounts, categories and products
```

## 7. Environment Configuration

`.env.example` values are placeholders only (`REPLACE_WITH_LOCAL_VALUE`):

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Main database connection string (owner role, local only) |
| `TEST_DATABASE_URL` | Separate test database used only when `NODE_ENV=test` |
| `SESSION_SECRET` | Signs/derives session material; required, app refuses to start without it |
| `PORT` / `APP_ORIGIN` | HTTP port and allowed origin (CORS + cookies) |
| `NODE_ENV` | `development` or `production` |
| `ADMIN_PASSWORD` | Initial password used by the seed script only |

## 8. Database Setup

Each project gets an isolated database + owner role in the shared user-space cluster,
with credentials written to git-ignored `.pgcreds/`:

```bash
tools/postgres/create-project-db.sh inv03_inventory   # already executed in this workspace
```

## 9. Running the Application

```bash
npm run dev        # API (tsx watch) + Vite dev server together
npm run build      # typecheck + server compile + SPA production build
NODE_ENV=production node dist/server/index.js   # production server (serves API + SPA)
```

## 10. Running Tests

```bash
npm test           # 33 integration tests (6 files) against the real test database
npm run typecheck  # server + client TypeScript, no emit
npm run build      # full production build
node scripts/shoot.mjs <baseURL> <outDir> <pages…> --login <email> <pw>   # screenshots + console check
node scripts/e2e-ui.mjs <baseURL>   # interactive browser E2E (create product, receive stock, oversell probe)
```

## 11. API Documentation

See [docs/api.md](docs/api.md) for all 21 routes, request/response shapes, status codes
and the role matrix.

## 12. Security Considerations

See [docs/security.md](docs/security.md). Highlights: role checks on every route, CSRF
header rule, rate limiting, strict CSP, parameterized SQL, scrypt hashing, secret scanning
(gitleaks) of the exact commit payload, and `npm audit` (0 vulnerabilities).

## 13. Verification Results (2026-10-13)

| Check | Result |
| --- | --- |
| TypeScript typecheck (server + client) | ✅ 0 errors |
| Production build (`npm run build`) | ✅ exit 0 |
| Integration tests | ✅ **33/33 passed** (auth 7, security 7, items 6, movements 7, concurrency 3, dashboard 3) |
| Production runtime (API smoke, port 3003) | ✅ health/static/SPA/CSRF/401/RBAC/business rules all verified |
| Concurrency (8 parallel issues vs 4 on hand) | ✅ 4×201, 4×409, final quantity 0 — no oversell |
| Browser E2E (`scripts/e2e-ui.mjs`) | ✅ 8/8 checks, 0 console errors, 0 page errors |
| Screenshots (admin 5, staff 3, mobile 3) | ✅ rendered with real data, 0 failed requests |
| `npm audit` | ✅ 0 vulnerabilities |
| gitleaks (per-file scan of all 233 commit-payload files) | ✅ 0 findings (13 hits only in git-ignored local `.env`/`.pgcreds` files that are excluded from any commit) |

## 14. Known Issues / Limitations

See [docs/known-issues.md](docs/known-issues.md).

## 15. Documentation Index

- [docs/api.md](docs/api.md) — routes, payloads, role matrix
- [docs/test-plan.md](docs/test-plan.md) · [docs/test-cases.md](docs/test-cases.md) · [docs/test-results.md](docs/test-results.md)
- [docs/bug-reports.md](docs/bug-reports.md) — defects found and fixed
- [docs/security.md](docs/security.md) · [docs/known-issues.md](docs/known-issues.md)
- [docs/screenshots/](docs/screenshots/) — admin, staff and mobile captures

---

## 16. Portfolio Screenshots and Latest QA

### Admin Dashboard

Inventory overview with stock valuation, low-stock alerts and recent movements.

![Admin Dashboard](docs/screenshots/admin/dashboard.png)

### Inventory Management

Product catalogue with search, filters and stock information.

![Inventory Management](docs/screenshots/admin/items.png)

### Stock Safety - Overselling Prevention

The application rejects stock issue requests that exceed available inventory.

![Overselling Prevention](docs/screenshots/admin/e2e-oversell-blocked.png)

### Role-Based Access

Staff users can view inventory and record permitted stock movements.

![Staff Dashboard](docs/screenshots/staff/dashboard.png)

### Latest Verified QA - 2026-11-03

| Verification | Result |
| --- | --- |
| Automated test suite | 33 passed / 33 total |
| Test files | 6 passed / 6 total |
| TypeScript typecheck | Passed |
| Production build | Passed |
| npm dependency audit | 0 reported vulnerabilities |
| Windows development launcher | Verified working |
| Vite ESM configuration | Build verified without warning |
| Local PostgreSQL integration | Verified |

These results reflect local development testing on 2026-11-03.
A clean dependency audit does not guarantee that the entire application is free of security vulnerabilities.
