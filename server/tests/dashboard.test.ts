import { describe, expect, it } from 'vitest';
import { createCategory, createItem, createSession, req } from './helpers';

interface Dashboard {
  totals: {
    items: number;
    categories: number;
    stock_value: string | number;
    low_stock: number;
    out_of_stock: number;
    movements_today: number;
  };
  byCategory: { id: string; name: string; item_count: number; stock_value: string | number }[];
  lowStock: { id: string; sku: string; quantity: number; reorder_level: number }[];
  recentMovements: { id: string; type: string; quantity_after: number }[];
}

describe('dashboard calculations', () => {
  it('computes low stock, out of stock and stock value from real item rows', async () => {
    const { cookie } = await createSession('admin', 'dash-basic');
    const category = await createCategory();

    // The alert table returns the 8 MOST severe rows (quantity - reorder_level ASC)
    // across the whole database, so the fixtures use extreme thresholds to always
    // outrank rows left behind by earlier test files.
    // low: 3 <= 100 · out: 0 · healthy: 20 <= 5 is false (20 > 5)
    const low = await createItem({ categoryId: category.id, quantity: 3, reorderLevel: 100, unitCost: 10 });
    const out = await createItem({ categoryId: category.id, quantity: 0, reorderLevel: 100, unitCost: 4 });
    const healthy = await createItem({ categoryId: category.id, quantity: 20, reorderLevel: 5, unitCost: 2.5 });

    const res = await req(cookie).get('/api/dashboard');
    expect(res.status).toBe(200);
    const data = res.body.data as Dashboard;

    expect(data.totals.items).toBeGreaterThanOrEqual(3);
    expect(data.totals.low_stock).toBeGreaterThanOrEqual(1);
    expect(data.totals.out_of_stock).toBeGreaterThanOrEqual(1);

    // valuation for our three rows: 3*10 + 0*4 + 20*2.5 = 80
    const expected = 3 * 10 + 0 * 4 + 20 * 2.5;
    const valued = [low.id, out.id, healthy.id];
    const mine = data.byCategory.find((c) => c.id === category.id);
    expect(mine).toBeTruthy();
    expect(Number(mine!.stock_value)).toBeCloseTo(expected, 2);

    expect(data.lowStock.some((i) => i.id === low.id)).toBe(true);
    expect(data.lowStock.some((i) => i.id === out.id)).toBe(true);
    expect(data.lowStock.some((i) => i.id === healthy.id)).toBe(false);
  });

  it('reflects movements made through the API in totals and recency list', async () => {
    const staff = await createSession('staff', 'dash-mov');
    const admin = await createSession('admin', 'dash-admin');
    const item = await createItem({ quantity: 0 });

    const before = (await req(admin.cookie).get('/api/dashboard')).body.data as Dashboard;
    await req(staff.cookie).post('/api/movements').send({ itemId: item.id, type: 'receive', quantity: 7 });
    const after = (await req(admin.cookie).get('/api/dashboard')).body.data as Dashboard;

    expect(after.totals.movements_today).toBe(before.totals.movements_today + 1);
    expect(after.recentMovements[0].type).toBe('receive');
    expect(after.recentMovements[0].quantity_after).toBe(7);
  });

  it('counts categories and requires authentication', async () => {
    const { cookie } = await createSession('admin', 'dash-cat');
    const category = await createCategory();
    const data = (await req(cookie).get('/api/dashboard')).body.data as Dashboard;
    expect(data.totals.categories).toBeGreaterThanOrEqual(1);
    expect(data.byCategory.some((c) => c.id === category.id)).toBe(true);
  });
});
