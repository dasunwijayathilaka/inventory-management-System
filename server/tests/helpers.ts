import request from 'supertest';
import { createApp } from '../app';
import { query } from '../db/pool';
import { hashPassword } from '../lib/password';
import type { Role } from '../modules/auth/types';

export const app = createApp();

let counter = 0;
export function nextId(prefix = 'x'): string {
  counter += 1;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export interface TestUser {
  id: string;
  email: string;
  password: string;
  role: Role;
  displayName: string;
}

export async function createUser(role: Role, label = 'user'): Promise<TestUser> {
  const email = `${label}-${nextId()}@inventory.test.local`;
  const password = 'TestPass!2345';
  const displayName = `${label}-${counter}`;
  const hash = await hashPassword(password);
  const result = await query<{ id: string }>(
    'INSERT INTO users (email, password_hash, display_name, role) VALUES ($1,$2,$3,$4) RETURNING id',
    [email, hash, displayName, role]
  );
  return { id: result.rows[0].id, email, password, role, displayName };
}

export async function login(user: TestUser): Promise<string> {
  const res = await request(app)
    .post('/api/auth/login')
    .set('X-Requested-With', 'XMLHttpRequest')
    .send({ email: user.email, password: user.password });
  if (res.status !== 201) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  const cookies = (res.headers['set-cookie'] ?? []) as unknown as string[];
  return cookies.map((c) => c.split(';')[0]).join('; ');
}

export async function createSession(role: Role, label = 'user') {
  const user = await createUser(role, label);
  const cookie = await login(user);
  return { user, cookie };
}

/** Authenticated request helper (also satisfies the CSRF custom-header rule). */
export function req(cookie?: string) {
  const builder = request(app);
  const make = (method: 'get' | 'post' | 'patch' | 'put' | 'delete') => (path: string) => {
    const test = builder[method](path);
    if (cookie) test.set('Cookie', cookie);
    test.set('X-Requested-With', 'XMLHttpRequest');
    return test;
  };
  return { get: make('get'), post: make('post'), patch: make('patch'), put: make('put'), delete: make('delete') };
}

let adminSessionPromise: Promise<{ user: TestUser; cookie: string }> | null = null;
/** Shared admin session for setup concerns (categories, users). */
export function adminSession() {
  if (!adminSessionPromise) adminSessionPromise = createSession('admin', 'setup');
  return adminSessionPromise;
}

export async function createCategory(label = 'Cat'): Promise<{ id: string; name: string }> {
  const { cookie } = await adminSession();
  const res = await req(cookie).post('/api/categories').send({
    name: `${label} ${nextId('C')}`,
    description: 'Synthetic test category'
  });
  if (res.status !== 201) throw new Error(`createCategory failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data as { id: string; name: string };
}

export interface ItemOptions {
  quantity?: number;
  reorderLevel?: number;
  unitCost?: number;
  categoryId?: string;
  sku?: string;
  name?: string;
}

/** Creates an active item, optionally seeding its opening quantity directly (audit-free baseline). */
export async function createItem(options: ItemOptions = {}) {
  const { cookie } = await adminSession();
  const categoryId = options.categoryId ?? (await createCategory()).id;
  const sku = options.sku ?? `SKU-${nextId('I').toUpperCase()}`;
  const res = await req(cookie).post('/api/items').send({
    sku,
    name: options.name ?? `Widget ${nextId('W')}`,
    categoryId,
    description: 'Synthetic test item',
    unit: 'unit',
    reorderLevel: options.reorderLevel ?? 5,
    unitCost: options.unitCost ?? 2.5,
    location: 'A1',
    isActive: true
  });
  if (res.status !== 201) throw new Error(`createItem failed: ${res.status} ${JSON.stringify(res.body)}`);
  const item = res.body.data as { id: string; sku: string; name: string; quantity: number };
  if (options.quantity && options.quantity > 0) {
    await query('UPDATE items SET quantity = $1 WHERE id = $2', [options.quantity, item.id]);
    item.quantity = options.quantity;
  }
  return item;
}

/** Records a movement through the public API. */
export async function move(
  cookie: string,
  body: { itemId: string; type: 'receive' | 'issue' | 'adjustment'; quantity?: number; delta?: number; reason?: string; note?: string }
) {
  return req(cookie).post('/api/movements').send(body);
}
