import { describe, expect, it } from 'vitest';
import { query } from '../db/pool';
import { createItem, createSession, req } from './helpers';

interface ChainRow {
  quantity_before: number;
  quantity_after: number;
  seq: number;
}

describe('concurrent stock updates', () => {
  it('never oversells: parallel issues of a limited quantity succeed exactly up to stock', async () => {
    const { cookie } = await createSession('staff', 'race-issue');
    const item = await createItem({ quantity: 10 });

    // 10 parallel requests × 2 units each = 20 requested against 10 on hand.
    const results = await Promise.all(
      Array.from({ length: 10 }, () => req(cookie).post('/api/movements').send({ itemId: item.id, type: 'issue', quantity: 2 }))
    );

    const ok = results.filter((r) => r.status === 201);
    const conflicts = results.filter((r) => r.status === 409);
    expect(ok).toHaveLength(5); // exactly 10 / 2 issues can succeed
    expect(conflicts).toHaveLength(5);
    for (const c of conflicts) expect(c.body.error.message).toMatch(/Insufficient stock/i);

    const detail = await req(cookie).get(`/api/items/${item.id}`);
    expect(detail.body.data.quantity).toBe(0);
    expect(detail.body.data.recent_movements).toHaveLength(5); // only successful issues are recorded
  }, 30000);

  it('keeps a gap-free audit chain under concurrency (every before equals the previous after)', async () => {
    const { cookie } = await createSession('staff', 'race-chain');
    const item = await createItem({ quantity: 20 });

    // Mix receives and issues concurrently; net effect must reconcile exactly.
    const sends = [
      ...Array.from({ length: 6 }, () => req(cookie).post('/api/movements').send({ itemId: item.id, type: 'receive', quantity: 5 })),
      ...Array.from({ length: 6 }, () => req(cookie).post('/api/movements').send({ itemId: item.id, type: 'issue', quantity: 3 }))
    ];
    const results = await Promise.all(sends);
    expect(results.every((r) => r.status === 201)).toBe(true); // 20 on hand covers 6×3 issued

    const chain = await query<ChainRow>(
      'SELECT quantity_before, quantity_after, seq FROM stock_movements WHERE item_id = $1 ORDER BY seq ASC',
      [item.id]
    );
    expect(chain.rows).toHaveLength(12); // 6 receives + 6 issues all succeeded
    let previous = 20; // opening stock was seeded directly, before any recorded movement
    for (const row of chain.rows) {
      expect(row.quantity_before).toBe(previous);
      previous = row.quantity_after;
    }
    expect(previous).toBe(20 + 6 * 5 - 6 * 3); // reconciles to the true arithmetic result

    const detail = await req(cookie).get(`/api/items/${item.id}`);
    expect(detail.body.data.quantity).toBe(previous);
  }, 30000);

  it('serialises competing adjustments so counts cannot interleave', async () => {
    const { cookie } = await createSession('manager', 'race-adj');
    const item = await createItem({ quantity: 100 });

    const results = await Promise.all([
      req(cookie).post('/api/movements').send({ itemId: item.id, type: 'adjustment', delta: -10, reason: 'Count A' }),
      req(cookie).post('/api/movements').send({ itemId: item.id, type: 'adjustment', delta: -10, reason: 'Count B' }),
      req(cookie).post('/api/movements').send({ itemId: item.id, type: 'adjustment', delta: 30, reason: 'Count C' })
    ]);
    expect(results.every((r) => r.status === 201)).toBe(true);

    const detail = await req(cookie).get(`/api/items/${item.id}`);
    expect(detail.body.data.quantity).toBe(110);

    const sum = await query<{ total: number }>('SELECT COALESCE(sum(delta), 0)::int AS total FROM stock_movements WHERE item_id = $1', [
      item.id
    ]);
    expect(sum.rows[0].total).toBe(10); // 100 + deltas = final quantity
  }, 30000);
});
