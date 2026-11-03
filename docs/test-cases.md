# Test Cases — Inventory Management System

Suite: `server/tests/` (Vitest + supertest, real PostgreSQL test database).
IDs are stable; results in [test-results.md](test-results.md).

## auth.test.ts — authentication (AUTH-01…07)
| ID | Case | Expected |
| --- | --- | --- |
| AUTH-01 | Login with valid credentials | 201, role returned, no `password_hash`, `HttpOnly` + `SameSite` cookie |
| AUTH-02 | Wrong password vs unknown account | identical 401 message (no enumeration) |
| AUTH-03 | Invalid login payload | 400 with Zod details |
| AUTH-04 | Logout | `/me` 200 → logout 200 → `/me` 401 (server-side revocation) |
| AUTH-05 | Expired session row | 401 |
| AUTH-06 | Mutation without `X-Requested-With` | 403 (CSRF) |
| AUTH-07 | Unauthenticated calls to protected namespaces | 401 on items/movements/dashboard/categories/me |

## security.test.ts — RBAC & hardening (SEC-01…07)
| ID | Case | Expected |
| --- | --- | --- |
| SEC-01 | All three roles read items/movements/dashboard/categories | 200 each |
| SEC-02 | Product creation by staff vs manager | staff 403, manager 201 |
| SEC-03 | Staff/manager blocked from categories, users, product deletion | 403 each |
| SEC-04 | Staff records all three movement types | 201 each (core duty allowed) |
| SEC-05 | Admin self-deactivate / self-re-role | 400 both (lockout protection) |
| SEC-06 | Malformed UUID path param | 400 validation error, no internals leaked |
| SEC-07 | Security headers on responses | nosniff, frame/CSP, referrer-policy present |

## items.test.ts — product management (ITEM-01…06)
| ID | Case | Expected |
| --- | --- | --- |
| ITEM-01 | Create → read → update | 201 (qty 0) / 200 with category name / 200 patched fields |
| ITEM-02 | Duplicate SKU | 409, original row untouched |
| ITEM-03 | Validation: missing name, unknown category, negative reorder, empty PATCH | 400/404/400/400 |
| ITEM-04 | Filters: search, stock level, category, pagination | correct rows and meta |
| ITEM-05 | Delete clean item vs item with history | hard delete (404 afterwards) vs deactivate with history preserved |
| ITEM-06 | SKU upper-casing + status filter | normalized SKU; inactive excluded from `status=active` |

## movements.test.ts — stock business rules (MV-01…07)
| ID | Case | Expected |
| --- | --- | --- |
| MV-01 | Receive with audit fields | 201, before 0 → after 12, performer recorded, item quantity updated |
| MV-02 | Issue above stock | 409 `Insufficient stock` + details; **no audit row**; quantity unchanged |
| MV-03 | Adjustment rules | 400 without reason, 400 zero delta, 409 below zero, 201 with reason |
| MV-04 | Payload shape per type | 400 for missing quantity / stray delta / zero receive |
| MV-05 | Inactive or missing item | 409 / 404 |
| MV-06 | List filters + detail endpoint | totals by item/type/search; detail 200; unknown id 404 |
| MV-07 | Item quantity equals latest `quantity_after` | always equal after mixed movements |

## concurrency.test.ts — parallel stock updates (CON-01…03)
| ID | Case | Expected |
| --- | --- | --- |
| CON-01 | 10 parallel issues × 2 against 10 on hand | exactly 5×201 + 5×409, final quantity 0, 5 audit rows |
| CON-02 | 6 receives + 6 issues in parallel | all 201; audit chain gap-free (each before = prior after), final = arithmetic net |
| CON-03 | Competing adjustments (−10, −10, +30) on 100 | all 201, final 110, `sum(delta)` reconciles to final quantity |

## dashboard.test.ts — calculations (DASH-01…03)
| ID | Case | Expected |
| --- | --- | --- |
| DASH-01 | Fixtures: low(3≤5), out(0), healthy(20>5) | low/out counts ≥ fixtures; category stock value = 3×10+0×4+20×2.5 = 80; lowStock lists low+out but not healthy |
| DASH-02 | Movement through API | `movements_today` +1; newest recent movement is the receive with `quantity_after` |
| DASH-03 | Category count and presence | totals.categories ≥ 1, new category appears in `byCategory` |

## Browser E2E (`scripts/e2e-ui.mjs`, real Chromium against production build)
| ID | Case | Expected |
| --- | --- | --- |
| E2E-01 | Login through the UI | lands on dashboard |
| E2E-02 | Category dropdown populated from API | non-empty option |
| E2E-03 | Create product via modal | row visible with generated SKU |
| E2E-04 | Receive 12 via movement modal | success banner reports before+12 |
| E2E-05 | Detail page reflects new quantity | on-hand = before+12 |
| E2E-06 | Item history contains the movement | note + before/after shown |
| E2E-07 | Issue 99 on 12 on hand | `Insufficient stock` surfaced in UI, no data change |
| E2E-08 | Audit page ordering | newest movement listed first |
| E2E-09/… | Screenshot passes (admin/staff/mobile) | 0 console errors, 0 page errors, 0 unexpected failed requests |
