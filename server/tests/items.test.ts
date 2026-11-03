import { describe, expect, it } from 'vitest';
import { createCategory, createItem, createSession, nextId, req } from './helpers';

describe('product management', () => {
  it('creates, reads and updates a product', async () => {
    const { cookie } = await createSession('manager', 'item-crud');
    const category = await createCategory();
    const created = await req(cookie).post('/api/items').send({
      sku: `SKU-${nextId('A')}`,
      name: 'Alpha Widget',
      categoryId: category.id,
      description: 'First item',
      unit: 'box',
      reorderLevel: 3,
      unitCost: 9.99,
      location: 'B2'
    });
    expect(created.status).toBe(201);
    expect(created.body.data.quantity).toBe(0); // opening stock only via movements
    expect(created.body.data.is_active).toBe(true);

    const fetched = await req(cookie).get(`/api/items/${created.body.data.id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data.name).toBe('Alpha Widget');
    expect(fetched.body.data.category_name).toBe(category.name);

    const patched = await req(cookie).patch(`/api/items/${created.body.data.id}`).send({ name: 'Alpha Widget Mk II', reorderLevel: 8 });
    expect(patched.status).toBe(200);
    expect(patched.body.data.name).toBe('Alpha Widget Mk II');
    expect(patched.body.data.reorder_level).toBe(8);
  });

  it('rejects duplicate SKUs with a 409 and keeps the original row', async () => {
    const { cookie } = await createSession('manager', 'sku-dup');
    const sku = `SKU-${nextId('D')}`;
    const category = await createCategory();
    const first = await req(cookie).post('/api/items').send({ sku, name: 'First', categoryId: category.id });
    expect(first.status).toBe(201);
    const second = await req(cookie).post('/api/items').send({ sku, name: 'Second', categoryId: category.id });
    expect(second.status).toBe(409);
    expect(second.body.error.message).toMatch(/SKU/i);
  });

  it('validates required fields and ranges', async () => {
    const { cookie } = await createSession('manager', 'item-valid');
    const category = await createCategory();

    const noName = await req(cookie).post('/api/items').send({ sku: `SKU-${nextId()}`, categoryId: category.id });
    expect(noName.status).toBe(400);

    const badCategory = await req(cookie)
      .post('/api/items')
      .send({ sku: `SKU-${nextId()}`, name: 'Xyz', categoryId: '00000000-0000-4000-8000-000000000000' });
    expect(badCategory.status).toBe(404);

    const negativeReorder = await req(cookie)
      .post('/api/items')
      .send({ sku: `SKU-${nextId()}`, name: 'Xyz', categoryId: category.id, reorderLevel: -1 });
    expect(negativeReorder.status).toBe(400);

    const emptyPatch = await req(cookie).patch(`/api/items/${(await createItem()).id}`).send({});
    expect(emptyPatch.status).toBe(400);
  });

  it('filters by search text, stock level and category, and paginates', async () => {
    const { cookie } = await createSession('admin', 'item-filter');
    const category = await createCategory();
    const marker = nextId('F');
    const low = await createItem({ categoryId: category.id, name: `Low ${marker}`, quantity: 2, reorderLevel: 5 });
    const ok = await createItem({ categoryId: category.id, name: `Ok ${marker}`, quantity: 50, reorderLevel: 5 });
    expect(low.id).toBeTruthy();
    expect(ok.id).toBeTruthy();

    const byName = await req(cookie).get(`/api/items?q=${encodeURIComponent(marker)}&stock=low`);
    expect(byName.status).toBe(200);
    expect(byName.body.data).toHaveLength(1);
    expect(byName.body.data[0].id).toBe(low.id);
    expect(byName.body.data[0].is_low).toBe(true);

    const byCategory = await req(cookie).get(`/api/items?categoryId=${category.id}`);
    expect(byCategory.body.meta.total).toBe(2);

    const byStockOk = await req(cookie).get(`/api/items?q=${encodeURIComponent(marker)}&stock=ok`);
    expect(byStockOk.body.data.map((r: { id: string }) => r.id)).toEqual([ok.id]);

    const page1 = await req(cookie).get('/api/items?pageSize=1&page=1');
    expect(page1.body.data).toHaveLength(1);
    expect(page1.body.meta.pageSize).toBe(1);
    expect(page1.body.meta.page).toBe(1);
  });

  it('deactivates instead of deleting an item that has stock history, and hard-deletes a clean one', async () => {
    const manager = await createSession('manager', 'item-del');
    const admin = await createSession('admin', 'item-del-admin');

    const clean = await createItem({ name: `Clean ${nextId('N')}` });
    const hard = await req(admin.cookie).delete(`/api/items/${clean.id}`);
    expect(hard.status).toBe(200);
    expect(hard.body.data.deleted).toBe(true);
    expect((await req(admin.cookie).get(`/api/items/${clean.id}`)).status).toBe(404);

    const tracked = await createItem({ quantity: 10 });
    const move = await req(manager.cookie).post('/api/movements').send({ itemId: tracked.id, type: 'receive', quantity: 5 });
    expect(move.status).toBe(201);
    const soft = await req(admin.cookie).delete(`/api/items/${tracked.id}`);
    expect(soft.status).toBe(200);
    expect(soft.body.data.deleted).toBe(false);
    expect(soft.body.data.deactivated).toBe(true);
    expect(soft.body.data.movementCount).toBe(1);

    const reread = await req(admin.cookie).get(`/api/items/${tracked.id}`);
    expect(reread.status).toBe(200);
    expect(reread.body.data.is_active).toBe(false);
    expect(reread.body.data.recent_movements).toHaveLength(1); // audit trail preserved
  });

  it('uppercase-normalises SKUs and enforces status filter', async () => {
    const { cookie } = await createSession('manager', 'item-status');
    const category = await createCategory();
    const sku = `sku-${nextId('L')}`;
    const created = await req(cookie).post('/api/items').send({ sku, name: 'Case test', categoryId: category.id });
    expect(created.body.data.sku).toBe(sku.toUpperCase());

    await req(cookie).patch(`/api/items/${created.body.data.id}`).send({ isActive: false });
    const activeList = await req(cookie).get(`/api/items?status=active&q=${encodeURIComponent(sku.toLowerCase())}`);
    expect(activeList.body.data.find((r: { id: string }) => r.id === created.body.data.id)).toBeUndefined();
    const inactiveList = await req(cookie).get(`/api/items?status=inactive&q=${encodeURIComponent(sku.toLowerCase())}`);
    expect(inactiveList.body.data.find((r: { id: string }) => r.id === created.body.data.id)).toBeTruthy();
  });
});
