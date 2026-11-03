import { describe, expect, it } from 'vitest';
import { query } from '../db/pool';
import { createItem, createSession, req } from './helpers';

describe('stock movement business rules', () => {
  it('receives stock and writes an auditable before/after trail', async () => {
    const { cookie, user } = await createSession('staff', 'mv-receive');
    const item = await createItem({ quantity: 0 });

    const res = await req(cookie).post('/api/movements').send({ itemId: item.id, type: 'receive', quantity: 12, note: 'Opening delivery' });
    expect(res.status).toBe(201);
    expect(res.body.data.delta).toBe(12);
    expect(res.body.data.quantity_before).toBe(0);
    expect(res.body.data.quantity_after).toBe(12);
    expect(res.body.data.performed_by).toBe(user.id);

    const detail = await req(cookie).get(`/api/items/${item.id}`);
    expect(detail.body.data.quantity).toBe(12);
    expect(detail.body.data.recent_movements[0].note).toBe('Opening delivery');
  });

  it('issues stock and blocks issues above the available quantity', async () => {
    const { cookie } = await createSession('staff', 'mv-issue');
    const item = await createItem({ quantity: 10 });

    const ok = await req(cookie).post('/api/movements').send({ itemId: item.id, type: 'issue', quantity: 6 });
    expect(ok.status).toBe(201);
    expect(ok.body.data.quantity_after).toBe(4);

    const tooMuch = await req(cookie).post('/api/movements').send({ itemId: item.id, type: 'issue', quantity: 5 });
    expect(tooMuch.status).toBe(409);
    expect(tooMuch.body.error.message).toMatch(/Insufficient stock/i);
    expect(tooMuch.body.error.details.available).toBe(4);

    const stillFour = await req(cookie).get(`/api/items/${item.id}`);
    expect(stillFour.body.data.quantity).toBe(4);
    expect(stillFour.body.data.recent_movements).toHaveLength(1); // failed issue left no trace
  });

  it('requires a reason for adjustments and refuses to drive stock negative', async () => {
    const { cookie } = await createSession('manager', 'mv-adj');
    const item = await createItem({ quantity: 7 });

    const noReason = await req(cookie).post('/api/movements').send({ itemId: item.id, type: 'adjustment', delta: -2 });
    expect(noReason.status).toBe(400);

    const zero = await req(cookie).post('/api/movements').send({ itemId: item.id, type: 'adjustment', delta: 0, reason: 'noop' });
    expect(zero.status).toBe(400);

    const tooNegative = await req(cookie).post('/api/movements').send({ itemId: item.id, type: 'adjustment', delta: -8, reason: 'Shrinkage' });
    expect(tooNegative.status).toBe(409);

    const good = await req(cookie).post('/api/movements').send({ itemId: item.id, type: 'adjustment', delta: -2, reason: 'Cycle count', note: 'Two damaged' });
    expect(good.status).toBe(201);
    expect(good.body.data.quantity_after).toBe(5);

    const detail = await req(cookie).get(`/api/items/${item.id}`);
    expect(detail.body.data.quantity).toBe(5);
    expect(detail.body.data.recent_movements[0].reason).toBe('Cycle count');
  });

  it('validates payload shape per movement type', async () => {
    const { cookie } = await createSession('staff', 'mv-valid');
    const item = await createItem({ quantity: 3 });

    const receiveNoQty = await req(cookie).post('/api/movements').send({ itemId: item.id, type: 'receive' });
    expect(receiveNoQty.status).toBe(400);

    const receiveWithDelta = await req(cookie).post('/api/movements').send({ itemId: item.id, type: 'receive', quantity: 1, delta: 2 });
    expect(receiveWithDelta.status).toBe(400);

    const adjustNoDelta = await req(cookie).post('/api/movements').send({ itemId: item.id, type: 'adjustment', reason: 'x' });
    expect(adjustNoDelta.status).toBe(400);

    const zeroReceive = await req(cookie).post('/api/movements').send({ itemId: item.id, type: 'receive', quantity: 0 });
    expect(zeroReceive.status).toBe(400);
  });

  it('blocks movements on inactive or missing items', async () => {
    const admin = await createSession('admin', 'mv-inactive');
    const staff = await createSession('staff', 'mv-inactive2');
    const item = await createItem({ quantity: 5 });
    await req(admin.cookie).patch(`/api/items/${item.id}`).send({ isActive: false });

    const inactive = await req(staff.cookie).post('/api/movements').send({ itemId: item.id, type: 'receive', quantity: 1 });
    expect(inactive.status).toBe(409);
    expect(inactive.body.error.message).toMatch(/inactive/i);

    const missing = await req(staff.cookie)
      .post('/api/movements')
      .send({ itemId: '00000000-0000-4000-8000-000000000000', type: 'receive', quantity: 1 });
    expect(missing.status).toBe(404);
  });

  it('lists movements with filters and detail endpoint returns the record', async () => {
    const { cookie } = await createSession('staff', 'mv-list');
    const item = await createItem({ quantity: 20 });
    await req(cookie).post('/api/movements').send({ itemId: item.id, type: 'issue', quantity: 5, note: 'issued for desk 3' });
    await req(cookie).post('/api/movements').send({ itemId: item.id, type: 'receive', quantity: 5 });

    const all = await req(cookie).get(`/api/movements?itemId=${item.id}`);
    expect(all.status).toBe(200);
    expect(all.body.meta.total).toBe(2);

    const issues = await req(cookie).get(`/api/movements?itemId=${item.id}&type=issue`);
    expect(issues.body.meta.total).toBe(1);
    expect(issues.body.data[0].type).toBe('issue');

    const search = await req(cookie).get(`/api/movements?q=${item.sku}`);
    expect(search.body.meta.total).toBe(2);

    const detail = await req(cookie).get(`/api/movements/${issues.body.data[0].id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.quantity_after).toBe(15);

    const missing = await req(cookie).get('/api/movements/00000000-0000-4000-8000-000000000000');
    expect(missing.status).toBe(404);
  });

  it('keeps the item quantity identical to the latest movement outcome', async () => {
    const { cookie } = await createSession('staff', 'mv-sync');
    const item = await createItem({ quantity: 4 });
    await req(cookie).post('/api/movements').send({ itemId: item.id, type: 'receive', quantity: 9 });
    await req(cookie).post('/api/movements').send({ itemId: item.id, type: 'issue', quantity: 3 });

    const latest = await query<{ quantity_after: number }>(
      'SELECT quantity_after FROM stock_movements WHERE item_id = $1 ORDER BY created_at DESC, seq DESC LIMIT 1',
      [item.id]
    );
    const detail = await req(cookie).get(`/api/items/${item.id}`);
    expect(detail.body.data.quantity).toBe(latest.rows[0].quantity_after);
  });
});
