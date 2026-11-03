# Known Issues & Limitations — Inventory Management System

## Fixed during QA (see bug-reports.md for detail)
1. **Item detail page destroyed movement feedback** — recording a movement triggered a full-page
   loading state that unmounted the modal, discarding its success message. Fixed: only the first
   load shows the full-page loader; refreshes keep the view (and open modal) mounted.
2. **Donut chart center label overflowed the ring** — raw totals (e.g. `11428.11`) rendered at
   1.5rem inside a small SVG hole. Fixed: values ≥ 10,000 render compactly (`11.4k`), exact
   value stays in the legend and sub-label.
3. **P1 copy residue in `index.html` meta description** — fixed to Inventory-specific text.
4. **Audit ordering ambiguity (previous session)** — movements created in one transaction shared
   `now()` timestamps, making `ORDER BY created_at, id` tie-breaking ambiguous. Fixed by
   migration `0002_movement_seq.sql` (monotonic `seq` per movement); tests assert a gap-free chain.

## Limitations (accepted, documented)
- **Single-node rate limiting** — limits are in-memory per process; behind a load balancer they
  would not aggregate. Fine for the portfolio/deployment scope, would need Redis/etc. to scale.
- **No realtime collaboration** — two admins editing the same product last-write-wins (updates
  are field-scoped PATCHes, and stock itself is race-safe via row locks; only descriptive
  metadata can be overwritten).
- **Movements are immutable, not reversible** — a mistake is corrected with an adjustment
  (which itself is audited), never by editing history. There is no "undo" button by design.
- **Products with history can be deactivated but not purged** — data-retention/GDPR-style hard
  erasure would need a dedicated purge workflow (not in scope).
- **Low-stock alerts are passive** — computed on the dashboard; no email/webhook notifications.
- **Seed/demo data lives in the dev database** — the test database is recreated from migrations
  for every test run; tests create their own synthetic rows.
- **Time zone** — timestamps are rendered in the browser's local time; stored as UTC (`timestamptz`).

## Environment notes (this workspace)
- PostgreSQL runs as a **user-space** cluster (`tools/postgres/start.sh`) on `127.0.0.1:55432`;
  it must be restarted after a session restore. Binaries live under `$HOME/pgroot`.
- Playwright's Chromium was reinstalled this session (`npx playwright install chromium`);
  system libraries come from `tools/browser-env.sh` (`$HOME/chromelibs`).
