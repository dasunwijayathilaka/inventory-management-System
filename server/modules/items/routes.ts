import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../../db/pool';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { validate } from '../../lib/validate';
import { requireAuth, requireRole } from '../../middleware/auth';

const uuid = z.string().uuid('Invalid id');

const itemFields = {
  sku: z.string().trim().min(2).max(40).transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2).max(160),
  categoryId: uuid,
  description: z.string().trim().max(2000).default(''),
  unit: z.string().trim().min(1).max(24).default('unit'),
  reorderLevel: z.number().int().min(0).max(1000000).default(0),
  unitCost: z.number().min(0).max(999999999).default(0),
  location: z.string().trim().max(120).default(''),
  isActive: z.boolean().default(true)
};

const createItemSchema = z.object(itemFields);
const updateItemSchema = z
  .object({
    sku: itemFields.sku.optional(),
    name: itemFields.name.optional(),
    categoryId: itemFields.categoryId.optional(),

    description: z.string().trim().max(2000).optional(),
    unit: z.string().trim().min(1).max(24).optional(),

    reorderLevel: z.number()
      .int()
      .min(0)
      .max(1000000)
      .optional(),

    unitCost: z.number()
      .min(0)
      .max(999999999)
      .optional(),

    location: z.string().trim().max(120).optional(),
    isActive: z.boolean().optional()
  })
  .refine(
    (data) => Object.values(data).some((value) => value !== undefined),
    { message: 'No fields to update' }
  );

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  categoryId: uuid.optional(),
  q: z.string().trim().max(120).optional(),
  stock: z.enum(['all', 'low', 'out', 'ok']).default('all'),
  status: z.enum(['all', 'active', 'inactive']).default('all')
});

export const itemsRouter = Router();

itemsRouter.get('/items', requireAuth, validate({ query: listQuery }), async (req, res) => {
  const q = req.query as unknown as z.infer<typeof listQuery>;
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (q.categoryId) {
    params.push(q.categoryId);
    clauses.push(`i.category_id = $${params.length}`);
  }
  if (q.q) {
    params.push(`%${q.q.toLowerCase()}%`);
    const p = `$${params.length}`;
    clauses.push(`(lower(i.name) LIKE ${p} OR lower(i.sku) LIKE ${p} OR lower(i.location) LIKE ${p})`);
  }
  if (q.status === 'active') clauses.push('i.is_active = true');
  if (q.status === 'inactive') clauses.push('i.is_active = false');
  if (q.stock === 'low') clauses.push('i.quantity <= i.reorder_level AND i.quantity > 0');
  if (q.stock === 'out') clauses.push('i.quantity = 0');
  if (q.stock === 'ok') clauses.push('i.quantity > i.reorder_level');

  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const total = await query<{ count: number }>(`SELECT count(*)::int AS count FROM items i ${whereSql}`, [...params]);

  params.push(q.pageSize, (q.page - 1) * q.pageSize);
  const rows = await query(
    `SELECT i.id, i.sku, i.name, i.description, i.unit, i.quantity, i.reorder_level,
            i.unit_cost, i.location, i.is_active, i.category_id, c.name AS category_name,
            i.created_at, i.updated_at,
            (i.quantity <= i.reorder_level) AS is_low, (i.quantity = 0) AS is_out,
            (i.quantity * i.unit_cost)::numeric(14,2) AS stock_value
       FROM items i JOIN categories c ON c.id = i.category_id
       ${whereSql}
      ORDER BY lower(i.name)
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  res.json({
    data: rows.rows,
    meta: {
      page: q.page,
      pageSize: q.pageSize,
      total: total.rows[0].count,
      totalPages: Math.max(1, Math.ceil(total.rows[0].count / q.pageSize))
    }
  });
});

itemsRouter.get('/items/:id', requireAuth, validate({ params: z.object({ id: uuid }) }), async (req, res) => {
  const { id } = req.params as { id: string };
  const result = await query(
    `SELECT i.*, c.name AS category_name, (i.quantity * i.unit_cost)::numeric(14,2) AS stock_value
       FROM items i JOIN categories c ON c.id = i.category_id WHERE i.id = $1`,
    [id]
  );
  if (result.rows.length === 0) throw notFound('Item not found');
  const recent = await query(
    `SELECT m.id, m.type, m.quantity, m.delta, m.quantity_before, m.quantity_after, m.reason, m.note,
            m.created_at, u.display_name AS performed_by
       FROM stock_movements m JOIN users u ON u.id = m.performed_by
      WHERE m.item_id = $1 ORDER BY m.created_at DESC, m.seq DESC LIMIT 10`,
    [id]
  );
  res.json({ data: { ...result.rows[0], recent_movements: recent.rows } });
});

itemsRouter.post('/items', requireRole('admin', 'manager'), validate({ body: createItemSchema }), async (req, res) => {
  const body = req.body as z.infer<typeof createItemSchema>;
  try {
    const result = await withTransaction(async (t) => {
      const cat = await t.query('SELECT 1 FROM categories WHERE id = $1', [body.categoryId]);
      if (cat.rowCount === 0) throw notFound('Category not found');
      const inserted = await t.query(
        `INSERT INTO items (sku, name, category_id, description, unit, quantity, reorder_level, unit_cost, location, is_active, created_by)
         VALUES ($1,$2,$3,$4,$5,0,$6,$7,$8,$9,$10)
         RETURNING *`,
        [body.sku, body.name, body.categoryId, body.description, body.unit, body.reorderLevel, body.unitCost, body.location, body.isActive, req.user!.id]
      );
      return inserted.rows[0];
    });
    res.status(201).json({ data: result });
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === '23505') throw conflict('An item with that SKU already exists');
    if (code === '23503') throw notFound('Category not found');
    throw error;
  }
});

itemsRouter.patch(
  '/items/:id',
  requireRole('admin', 'manager'),
  validate({ params: z.object({ id: uuid }), body: updateItemSchema }),
  async (req, res) => {
    const { id } = req.params as { id: string };
    const body = req.body as Partial<z.infer<typeof createItemSchema>>;
    const map: Record<string, string> = {
      sku: 'sku', name: 'name', categoryId: 'category_id', description: 'description',
      unit: 'unit', reorderLevel: 'reorder_level', unitCost: 'unit_cost',
      location: 'location', isActive: 'is_active'
    };
    const set: string[] = [];
    const params: unknown[] = [];
    for (const [key, column] of Object.entries(map)) {
      const value = (body as Record<string, unknown>)[key];
      if (value !== undefined) {
        params.push(value);
        set.push(`${column} = $${params.length}`);
      }
    }
    if (set.length === 0) throw badRequest('No fields to update');
    params.push(id);
    try {
      const result = await query(
        `UPDATE items SET ${set.join(', ')}, updated_at = now() WHERE id = $${params.length} RETURNING *`,
        params
      );
      if (result.rows.length === 0) throw notFound('Item not found');
      res.json({ data: result.rows[0] });
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === '23505') throw conflict('An item with that SKU already exists');
      if (code === '23503') throw notFound('Category not found');
      throw error;
    }
  }
);

itemsRouter.delete('/items/:id', requireRole('admin'), validate({ params: z.object({ id: uuid }) }), async (req, res) => {
  const { id } = req.params as { id: string };
  const movements = await query<{ count: number }>(
    'SELECT count(*)::int AS count FROM stock_movements WHERE item_id = $1',
    [id]
  );
  if (movements.rows[0].count > 0) {
    const result = await query(
      'UPDATE items SET is_active = false, updated_at = now() WHERE id = $1 RETURNING id, is_active',
      [id]
    );
    if (result.rows.length === 0) throw notFound('Item not found');
    res.json({ data: { id, deleted: false, deactivated: true, movementCount: movements.rows[0].count } });
    return;
  }
  const result = await query('DELETE FROM items WHERE id = $1 RETURNING id', [id]);
  if (result.rows.length === 0) throw notFound('Item not found');
  res.json({ data: { id, deleted: true } });
});
