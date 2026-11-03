# API Reference — Inventory Management System

Base URL: `/api` · All responses JSON: `{ "data": … }`, lists add `meta: { page, pageSize, total, totalPages }`,
errors: `{ "error": { "message", "code", "details?" } }`.

**Conventions**
- Every mutating request must send the `X-Requested-With: XMLHttpRequest` header (CSRF double-submit rule), otherwise **403**.
- Unauthenticated requests receive **401**; role violations **403**; missing records **404**; business-rule conflicts **409**; validation failures **400** (`error.details` lists the Zod issues).
- Session is an `httpOnly`, `SameSite` cookie. Rate limits: 600 req/15 min per API client, 10 login attempts/15 min per client.

## Role matrix

| Route | staff | manager | admin |
| --- | --- | --- | --- |
| Read items / movements / dashboard / categories | ✅ | ✅ | ✅ |
| Create/edit products | ❌ 403 | ✅ | ✅ |
| Delete products | ❌ 403 | ❌ 403 | ✅ |
| Record movements (receive/issue/adjustment) | ✅ | ✅ | ✅ |
| Categories create/edit/delete | ❌ | ❌ | ✅ |
| Users list/create/edit | ❌ | ❌ | ✅ |

## Routes (21)

### Health
- `GET /api/health` → `{ status: "ok" }` (public)

### Authentication & users — `/api/auth`
- `POST /api/auth/login` `{ email, password }` → **201** `{ id, email, displayName, role, isActive }` + session cookie · 401 on bad credentials (identical message for unknown account) · rate-limited
- `POST /api/auth/logout` → **200** (revokes session row)
- `GET /api/auth/me` → **200** `{ id, email, displayName, role }` · 401 when signed out
- `GET /api/auth/users` → **200** `[{ id, email, displayName, role, isActive }]` · admin only
- `POST /api/auth/users` `{ email, password(≥8), displayName, role }` → **201** · admin only · 409 duplicate email
- `PATCH /api/auth/users/:id` `{ displayName?, role?, isActive?, password? }` → **200** · admin only · **400** if an admin tries to deactivate or re-role their own account

### Categories — `/api/categories`
- `GET /api/categories` → **200** `[{ id, name, description, created_at, item_count }]`
- `POST /api/categories` `{ name(2-80), description? }` → **201** · admin only · 409 duplicate name
- `PATCH /api/categories/:id` `{ name?, description? }` → **200** · admin only
- `DELETE /api/categories/:id` → **200** `{ id, deleted: true }` · admin only · **409** `Category still has items` with `details.itemCount`

### Products — `/api/items`
- `GET /api/items?page&pageSize&q&categoryId&stock&status` → **200** list
  - `stock`: `all|low|out|ok` (`low` = `quantity ≤ reorder_level AND quantity > 0`; `out` = `quantity = 0`; `ok` = above reorder)
  - `status`: `all|active|inactive` · `q` matches name/SKU/location (case-insensitive)
  - Row fields include `is_low`, `is_out`, `stock_value` (= quantity × unit_cost)
- `GET /api/items/:id` → **200** item + `recent_movements` (last 10, newest first) · 400 invalid UUID · 404 unknown
- `POST /api/items` `{ sku(upper-cased), name, categoryId, description?, unit?, reorderLevel?, unitCost?, location?, isActive? }` → **201** with `quantity: 0` (opening stock only via movements) · manager/admin · 409 duplicate SKU · 404 unknown category
- `PATCH /api/items/:id` same fields (all optional, at least one) → **200** · manager/admin
- `DELETE /api/items/:id` → admin only:
  - no movements → **200** `{ deleted: true }` (row removed)
  - has movements → **200** `{ deleted: false, deactivated: true, movementCount }` — history is preserved, product stops appearing as active

### Stock movements — `/api/movements`
- `POST /api/movements` (any authenticated role) — runs in a transaction with `FOR UPDATE` on the item row:
  - `{ itemId, type: "receive", quantity(≥1), note? }` → **201**, `delta = +quantity`
  - `{ itemId, type: "issue", quantity(≥1), note? }` → **201**, `delta = −quantity` · **409** `Insufficient stock` with `details.available/requested`
  - `{ itemId, type: "adjustment", delta(≠0), reason(required), note? }` → **201` · **400** missing/zero delta or missing reason · **409** if result would be negative
  - **409** if the item is inactive · **404** unknown item
  - Response: full movement row incl. `quantity_before`, `quantity_after`, `performed_by`, `item_sku`
- `GET /api/movements?page&pageSize&itemId&type&q` → **200** audit list (newest first by `created_at`, tie-broken by monotonic `seq`), includes `item_sku`, `item_name`, `performed_by`
- `GET /api/movements/:id` → **200** single movement · 404 unknown

### Dashboard — `/api/dashboard`
- `GET /api/dashboard` → **200**
  ```json
  { "data": {
      "totals": { "items", "categories", "stock_value", "low_stock", "out_of_stock", "movements_today" },
      "byCategory": [ { "id", "name", "item_count", "stock_value" } ],
      "lowStock":   [ { "id", "sku", "name", "quantity", "reorder_level", "unit", "category_name" } ],
      "recentMovements": [ { "id", "type", "quantity", "delta", "quantity_after", "created_at", "item_sku", "item_name", "performed_by" } ]
  } }
  ```
  `low_stock` excludes zero-quantity rows (those are counted in `out_of_stock`); the `lowStock` alert table shows both (≤ reorder level).

## Status-code summary

| Code | Meaning in this API |
| --- | --- |
| 200/201 | Success / created |
| 400 | Validation failed (`error.details`), or forbidden self-modification |
| 401 | No/expired session |
| 403 | Wrong role or missing `X-Requested-With` header |
| 404 | Unknown id |
| 409 | Business-rule conflict (duplicate SKU/name, insufficient stock, category in use) |
| 429 | Rate limit exceeded |
