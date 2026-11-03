# Security Notes — Inventory Management System

## Threat model & scope

Single-tenant internal inventory tool. Assets: product/stock integrity, the movement audit
trail, user accounts and sessions. Attack surface: browser sessions (XSS/CSRF), privilege
escalation between staff/manager/admin, IDOR on UUID resources, inventory manipulation
(oversell/negative stock), credential stuffing (rate limiting), supply chain (dependencies).

## Controls implemented (server-side)

### Authentication
- scrypt password hashing (`server/lib/password.ts`), per-user salt, timing-safe comparison
- Session = random token in an `httpOnly`, `SameSite=Lax`, `Path=/` cookie; only the SHA-256
  hash is stored in `sessions`, so a DB leak cannot be replayed as a cookie
- Sessions expire server-side; logout deletes the row (immediate revocation)
- Login responses are identical for unknown account vs wrong password (no user enumeration)
- Login rate limit: 10 attempts / 15 min / client (429)

### Authorization (RBAC)
- `requireAuth` + `requireRole('admin'|'manager'|…)` middleware on every route
- Roles verified in tests: staff can record movements but cannot mutate the catalogue;
  managers may create/edit products but never delete; admin-only categories/users/deletion
- Admins cannot deactivate or re-role their own account (400) — lockout protection
- Every failure mode returns 403 without leaking whether the resource exists

### CSRF
- All non-GET requests require the `X-Requested-With: XMLHttpRequest` custom header
  (cross-origin requests cannot set it without CORS approval; CORS origin is pinned to
  `APP_ORIGIN` with `credentials: true`), otherwise 403

### Input validation
- Zod schema on every body/query/params; UUID format enforced (malformed ids → 400)
- Pagination bounded (`pageSize ≤ 100`), search strings length-capped, JSON body ≤ 100 kB
- All SQL uses parameter binding (`pg`); no string-built values (search uses bound `LIKE`)

### Session/transport hardening
- `helmet`-grade headers: strict CSP (`script-src 'self'`), `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer`, frame denial, HSTS in production, `X-Powered-By` removed
- Static SPA served with the same headers; SPA fallback never swallows `/api/*` paths

### Business-rule security (integrity)
- Movements execute inside a transaction with `SELECT … FOR UPDATE`, so concurrent
  requests cannot oversell stock or interleave count corrections (tested with parallel requests)
- Failed movements leave **no** audit rows and never mutate `items.quantity`
- `stock_movements` is append-only from the application (no update/delete routes);
  monotonic `seq` makes the chain verifiable end-to-end (test asserts gap-free before/after chain)
- Deletion of a product with history is refused; it is deactivated instead, preserving attribution

## Dependency & secret hygiene
- `npm audit`: **0 vulnerabilities** (verified 2026-10-13 on `package-lock.json`)
- **gitleaks 8.30.1** (checksum-verified binary): per-file scan of every one of the **233
  files that would be committed** → **0 findings**. The workspace-wide scan flagged 13
  files — all git-ignored local secret stores (`.pgcreds/*.env`, per-project `.env`) that
  `.gitignore` excludes from any commit; this is expected and correct.
- `.env.example` contains only `REPLACE_WITH_LOCAL_VALUE` placeholders
- `.gitignore` covers `.env`, `.env.*` (except `.env.example`), `.pgcreds/`, `.pgdata/`,
  `*.log`, `.server.pid`, `seeds/*.local.txt`

## Verified security tests (7 in `server/tests/security.test.ts` + 7 in `auth.test.ts`)
1. Unauthenticated access → 401 on every protected namespace
2. Role matrix (staff/manager/admin) on products, categories, users, deletion
3. CSRF header missing → 403 on mutations
4. Admin cannot deactivate/re-role self → 400
5. Malformed UUID → 400 validation error, no stack/internal leak
6. Security headers present on responses
7. Session revocation (logout) and expiry both yield 401
8. Login failure message parity (no enumeration) and login payload validation

## Known residual risks
- Rate limits are per-process (in-memory); not suitable for multi-node deployment without a shared store
- No account lockout after repeated failures (only throttling) — deliberate, to avoid DoS-lockout of staff
- Single-tenant; no per-object ACLs beyond roles (acceptable for the stated scope)
