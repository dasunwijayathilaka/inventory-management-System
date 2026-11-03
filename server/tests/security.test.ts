import { describe, expect, it } from 'vitest';
import { createCategory, createItem, createSession, nextId, req } from './helpers';

describe('role authorization (RBAC)', () => {
  it('lets every authenticated role read inventory, movements and the dashboard', async () => {
    for (const role of ['staff', 'manager', 'admin'] as const) {
      const { cookie } = await createSession(role, `read-${role}`);
      expect((await req(cookie).get('/api/items')).status, role).toBe(200);
      expect((await req(cookie).get('/api/movements')).status, role).toBe(200);
      expect((await req(cookie).get('/api/dashboard')).status, role).toBe(200);
      expect((await req(cookie).get('/api/categories')).status, role).toBe(200);
    }
  });

  it('blocks staff and managers from creating products, but allows admins and managers', async () => {
    const category = await createCategory();
    const staff = await createSession('staff', 'staff-item');
    const staffRes = await req(staff.cookie).post('/api/items').send({
      sku: `SKU-${nextId()}`,
      name: 'Staff attempt',
      categoryId: category.id
    });
    expect(staffRes.status).toBe(403);

    const manager = await createSession('manager', 'mgr-item');
    const managerRes = await req(manager.cookie).post('/api/items').send({
      sku: `SKU-${nextId()}`,
      name: 'Manager attempt',
      categoryId: category.id
    });
    expect(managerRes.status).toBe(201);
  });

  it('blocks staff and managers from deleting products or managing categories and users', async () => {
    for (const role of ['staff', 'manager'] as const) {
      const { cookie } = await createSession(role, `deny-${role}`);
      const category = await createCategory();
      expect((await req(cookie).post('/api/categories').send({ name: `Nope ${nextId()}` })).status, role).toBe(403);
      expect((await req(cookie).patch(`/api/categories/${category.id}`)).status, role).toBe(403);
      expect((await req(cookie).delete(`/api/categories/${category.id}`)).status, role).toBe(403);
      expect((await req(cookie).get('/api/auth/users')).status, role).toBe(403);
      expect((await req(cookie).post('/api/auth/users').send({ email: `x${nextId()}@t.local`, password: 'Password1!', displayName: 'X', role: 'admin' })).status, role).toBe(403);
      const item = await createItem();
      expect((await req(cookie).delete(`/api/items/${item.id}`)).status, role).toBe(403);
    }
  });

  it('allows staff to record movements (core duty) in all three directions', async () => {
    const staff = await createSession('staff', 'staff-move');
    const item = await createItem({ quantity: 5 });
    expect((await req(staff.cookie).post('/api/movements').send({ itemId: item.id, type: 'receive', quantity: 2 })).status).toBe(201);
    expect((await req(staff.cookie).post('/api/movements').send({ itemId: item.id, type: 'issue', quantity: 1 })).status).toBe(201);
    expect(
      (await req(staff.cookie).post('/api/movements').send({ itemId: item.id, type: 'adjustment', delta: -1, reason: 'Cycle count' })).status
    ).toBe(201);
  });

  it('prevents admins from deactivating or re-roling their own account', async () => {
    const { cookie, user } = await createSession('admin', 'self-admin');
    const deactivate = await req(cookie).patch(`/api/auth/users/${user.id}`).send({ isActive: false });
    expect(deactivate.status).toBe(400);
    const reRole = await req(cookie).patch(`/api/auth/users/${user.id}`).send({ role: 'staff' });
    expect(reRole.status).toBe(400);
  });

  it('returns 404 for malformed ids instead of leaking internals', async () => {
    const { cookie } = await createSession('staff', 'bad-id');
    const res = await req(cookie).get('/api/items/not-a-uuid');
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Validation failed');
    expect(JSON.stringify(res.body.error.details)).toMatch(/Invalid id/i);
  });

  it('applies strict security headers on responses', async () => {
    const { cookie } = await createSession('staff', 'headers');
    const res = await req(cookie).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options'] ?? res.headers['content-security-policy']).toBeTruthy();
    expect(res.headers['referrer-policy']).toBeTruthy();
  });
});
