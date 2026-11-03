# Bug Reports — Inventory Management System

Defects discovered by QA (automated tests, code review, browser E2E) and their resolution.
All listed defects are **fixed and re-verified** unless marked otherwise.

## BUG-001 — Movement success feedback was destroyed on the item detail page
- **Severity:** High (core workflow UX/data visibility)
- **Detected by:** Interactive browser E2E (`scripts/e2e-ui.mjs`) — `.alert-success` never appeared
- **Observed:** `POST /api/movements` returned 201, but the detail page flipped to a full-page
  loading state on refresh, which **unmounted the open modal**. When the page came back the
  modal re-mounted empty: no success message, no confirmation of the new quantity.
- **Root cause:** `ItemDetailPage.load()` always called `setLoading(true)`; the early-return
  `if (loading) return <LoadingBlock/>` removed the modal subtree from the tree.
- **Fix:** Full-page loader only before the *first* successful load (`loadedOnce` ref);
  subsequent refreshes keep the current view mounted. Errors now render inline instead of
  replacing an already-loaded page.
- **Verified by:** E2E checks "receive stock recorded with success feedback",
  "detail page shows updated quantity", "movement appears in item history" (8/8 pass).

## BUG-002 — Donut chart center label overflowed the ring
- **Severity:** Low (visual)
- **Detected by:** Visual inspection of `docs/screenshots/admin/dashboard.png`
- **Observed:** Center text (e.g. `11428.11`) at 1.5rem was wider than the donut hole and
  spilled across the colored ring, overlapping it.
- **Fix:** `DonutChart` renders totals ≥ 10,000 compactly (`11.4k`), other totals
  locale-formatted with ≤ 2 decimals; exact value remains in the sub-label and legend.
- **Verified by:** Re-captured dashboard screenshots (admin + mobile) show the label fully
  inside the hole.

## BUG-003 — `index.html` meta description still described project 1
- **Severity:** Low (copy residue from the P1 scaffold)
- **Detected by:** Review of the built `client/dist/index.html`
- **Observed:** `<meta name="description" content="QA Test Management Platform" />`
- **Fix:** Replaced with Inventory-specific description; same class of defect had already
  been caught in project 2 — added to the per-project checklist.

## BUG-004 — Audit rows in one transaction were not totally ordered (previous session)
- **Severity:** Medium (data integrity/observability)
- **Detected by:** Audit-consistency check comparing `items.quantity` against the "last"
  movement — `ORDER BY created_at, id` tie-broke ambiguously when several movements were
  committed in the same transaction (identical `now()` timestamps).
- **Fix:** Migration `0002_movement_seq.sql` adds a monotonic `seq`; every query that orders
  movements uses `ORDER BY created_at DESC, seq DESC`.
- **Verified by:** `concurrency.test.ts` asserts every movement's `quantity_before` equals the
  previous row's `quantity_after` across 12 concurrently-created movements (gap-free chain),
  and `movements.test.ts` asserts item quantity equals the latest `quantity_after`.

## Test defect found during final verification (not a product bug)
6. **DASH-01 flaked once in the final run** — the dashboard's alert table is `LIMIT 8` ordered
   by severity (`quantity - reorder_level`), and rows accumulated by earlier test files in the
   same run outranked the test fixture, so the fixture dropped out of the top 8. Product
   behavior was correct; the fixture was not. Fixed by giving the fixtures reorder level 100
   (most severe ranking possible). Re-verified: **3 consecutive green runs** (33/33).

## Test defects found while writing the suite (not product bugs)
Recorded for honesty — all were in the *tests*, fixed before the suite went green:
1. `concurrency.test.ts` expected 6 chain rows when 12 movements were actually sent (wrong count).
2. Chain test started its `previous` cursor at 0 although opening stock is seeded directly (must start at 20).
3. `dashboard.test.ts` destructured `.totals` but then read `.byCategory` off it (TypeError).
4. `items.test.ts` asserted the old soft-delete response shape (`is_active`) instead of the
   real `{ deleted:false, deactivated:true, movementCount }` contract, and used a search term
   (`CASE-`) that could not match any SKU.
5. `security.test.ts` expected the raw Zod message as the top-level error `message`, but the
   API wraps validation failures as `Validation failed` with field details.
